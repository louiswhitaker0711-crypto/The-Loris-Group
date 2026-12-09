"""POST /kpi-bulletin: the office KPI bulletin for the group chat (the Owner, 9 Dec 2026).

Admins only. Reads the same numbers as Field KPIs (GET /owneriq/summary, so
the same scope, the same left-out days and the same eye toggles), works out
the office's steps and conversions against the Law of Averages and the
standouts (core/kpi_bulletin.py), then has the AI write a headline, what's
good and what to work on. The Admin edits the words before the poster is made.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import uuid
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from auth import get_current_user
from core.brand import BRITISH_ENGLISH, SELF_EMPLOYED_TERMS
from core.kpi_bulletin import build_facts, fallback_writing, previous_range
from core.llm_keys import anthropic_api_key
from core.rate_limit import take_ai_quota
from routes.daily_breakdown import no_dashes
from routes.owneriq import owneriq_summary

logger = logging.getLogger(__name__)
router = APIRouter()


class BulletinIn(BaseModel):
    from_date: Optional[str] = None
    to_date: Optional[str] = None
    exclude: Optional[str] = None


SYSTEM = (
    "You write a short KPI bulletin for a door-to-door sales office's WhatsApp group, "
    "from the Owner. Self-employed Brand Ambassadors (BAs) sign up customers to The "
    "Modern Milkman. Judge everything against the Owner's Law of Averages for a day "
    "(120 doors, 70 spoken to, 25 pitched, 15 closed, 4+ sign-ups), never against the "
    "office average. As an office, the piece average (sign-ups per BA per day) is good at 3 "
    "or more, amber from 2 to under 3 and red under 2: an office on 3 is doing well, so say "
    "so (4+ is each BA's own aim). Lead with the positives and be encouraging, never "
    "negative: anything trending up on the period before is a positive worth saying. "
    "Use their words: 'pitched' (never 'presented'), 'sign-ups', "
    "'spoken to'. Direct, warm, energetic, plain; no hype words, no dashes, no emojis "
    "except at most one in the headline. Never invent a number: use only the figures "
    "given. " + BRITISH_ENGLISH + " " + SELF_EMPLOYED_TERMS
)

PROMPT = """Here are the office's field numbers for {when} as JSON. office_steps is the
average per BA per day against the Law of Averages (target; for sign-ups the office's
good is 3, see 'good'), with 'before' and 'trend' against the period before (previous_range); office_rates is each
step's conversion against good; standouts were picked by the app; people is each
BA's own numbers (per_day and rates in %).

{facts}

Write JSON only, in this shape:
{{"headline": "one line, under 12 words, where we are as an office",
  "good": ["2 to 4 short lines: what's going well, naming the people behind it where it helps"],
  "work_on": ["1 to 3 short lines: the next step up for the office and how to do it on the doors, as a team, framed positively; NEVER name or point at any individual here"]}}
Only name people for positives. Never name anyone in work_on.
Each line under 25 words. Pick out what matters; don't list every number."""


def _when(r: dict) -> str:
    a, b = r.get("from"), r.get("to")
    return f"the day {a}" if a == b else f"{a} to {b}"


@router.post("/kpi-bulletin")
async def kpi_bulletin(body: BulletinIn, request: Request):
    me = await get_current_user(request)
    if me.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Only Admins can share the KPI bulletin.")
    summary = await owneriq_summary(request, from_date=body.from_date, to_date=body.to_date,
                                    mc_pin=None, own_office=False, exclude=body.exclude,
                                    include_zero=False, team_of=None)
    prev = None
    try:
        r = summary.get("range") or {}
        pf, pt = previous_range(r["from"], r["to"])
        prev = await owneriq_summary(request, from_date=pf, to_date=pt, mc_pin=None, own_office=False,
                                     exclude=body.exclude, include_zero=False, team_of=None)
    except Exception:
        logger.exception("KPI bulletin: couldn't read the period before")
    facts = build_facts(summary, prev)
    if not facts["people_count"]:
        raise HTTPException(status_code=400, detail="No field numbers for these days yet.")

    writing, ai = fallback_writing(facts), False
    key = anthropic_api_key()
    if key:
        take_ai_quota(me)  # per-person hourly AI cap (core/rate_limit.py)
        try:
            from emergentintegrations.llm.chat import LlmChat, UserMessage
            chat = LlmChat(api_key=key, session_id=f"kpi-bulletin-{uuid.uuid4().hex[:10]}",
                           system_message=SYSTEM).with_model("anthropic")
            for_ai = {k: facts[k] for k in ("office_steps", "office_rates", "standouts", "people_count", "previous_range")}
            for_ai["people"] = [{k: p[k] for k in ("name", "days", "per_day", "rates")} for p in facts["people"]]
            text = await asyncio.wait_for(chat.send_message(UserMessage(text=PROMPT.format(
                when=_when(facts["range"]), facts=json.dumps(for_ai)))), timeout=30)
            writing = parse_writing(text if isinstance(text, str) else str(text))
            writing["work_on"] = office_only(writing["work_on"], [p["name"] for p in facts["people"]])
            ai = True
        except Exception:
            logger.exception("KPI bulletin AI call failed; using plain wording")
    return {**facts, "writing": writing, "ai": ai}


def office_only(lines: list[str], names: list[str]) -> list[str]:
    """Work-ons are for the office as a whole (the Owner, 9 Dec 2026): people
    are only named for positives, so a line naming anyone is dropped."""
    firsts = {n.split(" ")[0].lower() for n in names if n}
    return [ln for ln in lines if not firsts & set(re.findall(r"[a-z']+", ln.lower()))]


def parse_writing(text: str) -> dict:
    """The model's JSON, tidied: strings only, no dashes, sensible lengths."""
    m = re.search(r"\{.*\}", text or "", flags=re.S)
    if not m:
        raise ValueError("no JSON in the reply")
    d = json.loads(m.group(0))
    lines = lambda v, n: [no_dashes(str(x)).strip() for x in (v or []) if str(x).strip()][:n]  # noqa: E731
    return {"headline": no_dashes(str(d.get("headline") or "")).strip() or "Where we are as an office",
            "good": lines(d.get("good"), 5), "work_on": lines(d.get("work_on"), 4)}
