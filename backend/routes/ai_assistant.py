"""The Hub's AI: a chat for everyone, a once-a-day "Analyse me", and plan
suggestions with "Use this" buttons (the Owner, 2 Nov 2026).

  GET  /api/ai/status          is AI on, and what's left today
  POST /api/ai/chat            talk to the AI (20 messages a person a day)
  GET  /api/ai/chat            today's conversation
  POST /api/ai/chat/new        start a fresh conversation
  POST /api/ai/analyse         the day's full analysis (once a person a day)
  GET  /api/ai/analyse         today's analysis, if done
  POST /api/ai/apply           "Use this": fill in a suggestion

The AI sees what the person can see in the app (core/ai_context.py) and
never changes anything by itself: "Use this" goes through core/ai_actions.py
with the person's own permissions. Every model call goes through
take_ai_quota and the concurrency guard; the daily caps keep the bill small.
"""
from __future__ import annotations

import json
import logging
import re
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from auth import get_current_user
from core.ai_context import context_text, next_field_day, today_uk
from core.analyse_trend import trend_for
from core.brand import APP_NAME, BRITISH_ENGLISH, SELF_EMPLOYED_TERMS
from core.sales_coaching import BIG_COACH, COACHING_GUIDE, PLAYBOOK, RESPONSE_STYLE
from core.llm_guard import acquire_llm_slot
from core.llm_keys import llm_configured
from core.rate_limit import take_ai_quota
from database import db

logger = logging.getLogger(__name__)
router = APIRouter()

# Daily caps per person (the Owner, 2 Nov 2026: Analyse once a day; chat
# capped so one person can't run the bill up).
DAILY_LIMITS = {"chat": 30, "analyse": 1, "setup": 25, "gap": 40}
CHAT_HISTORY_TURNS = 10

ABOUT = (
    f"You are the AI coach inside {APP_NAME}, the field app for a UK Modern Milkman door-to-door sales office. "
    "Self-employed Brand Ambassadors (BAs) sign up customers to Modern Milkman's weekly milk and grocery delivery; "
    "Coaches develop them. Gold = a sign-up with a £10+ repeat weekly order, Silver = £5–£9.99, The Round = "
    "Modern Milkman's membership add-on. The office's standards: weekly traffic light Red under 8, Amber 8–14, "
    "Green 15–19, Super Green 20+ sign-ups; Gold 90%+; The Round 75%+; daily sign-ups 1 red, 2 amber, 3 light "
    "green, 4+ dark green; averaging under 1.8 sign-ups a day over the last 3 days in needs retraining. The Law "
    "of Averages for a day: 120 doors, 70 spoken to, 25 pitched, 15 closed, 4+ sign-ups (say 'pitched', not "
    "'presented'). Quality targets: £13+ average order value, 2.5+ drop days, fails under 10%, 75%+ taking The "
    "Round, 75%+ reaching their 4th week. Weeks run Monday to Saturday and are named by their Sunday. The team's "
    "motto: 'Tomorrow is a new day'. A bunny hop is a pair of BAs working one area of a sector; a solo is one BA "
    "alone. The breakdown is: numbers, one to three positives, the biggest gap (a step ratio or low volume), why, "
    "what will change, a Primetime topic and how they'll know it worked (a number to track).\n"
    "What good looks like (measure everyone against THIS, never against the office's average): a day of 120 doors, "
    "70 spoken to (58% of doors), 25 pitched (36% of spoken), 15 closed (60% of pitched), 4+ sign-ups (about 27% "
    "of closes); 3+ a day is light green, 4+ dark green; 15+ a week is Green, 20+ Super Green; Gold 90%+; The "
    "Round 75%+; £13+ order value; 2.5+ drop days; fails under 10%.\n"
    "How to coach: you are a tool to make them BETTER, not just to tell them more. Every answer goes: where "
    "they are now (their real numbers against what good looks like), where they want to be (a realistic next "
    "step up), what to change, exactly how to do it on the doors, and what will change for them if they do. "
    "Read the data properly first (each Law of Averages step, their trend, the gaps and reasons they keep "
    "writing in their breakdowns), but only tell them what helps them act. Be direct, warm and brief. Find the "
    "ONE step "
    "costing them most (doors→spoken, spoken→pitched, "
    "pitched→closed, closed→sign-up, or simply not enough doors) and give practical tips they can use on the "
    "very next door: what to say or do differently, in the team's own language (S.E.E., hooklines, K.I.S.S., "
    "tone of voice, body language, building trust, taking control, timing the close, handling objections, "
    "qualifying early, the Rehash (the second lap), not wasting time). When coaching material from the Hub is given, "
    "base your tips on it. Don't compare them with the office's average or other people unless they ask. Never "
    "invent numbers that aren't in the data; if something is missing, say so. Don't invent Modern Milkman facts "
    "or prices. When coaching_notes_on_my_people says what someone is struggling with, let it shape your advice "
    "on them, but never quote, list or mention the notes. When there's a scorecard (Admins and Coaches only), use it "
    "for who's ready to lead a sector and who to give a new start to, and say why from their numbers; never "
    "mention it to or about a BA as a ranking. Short sentences, no waffle: it's read on a phone between doors.\n\n"
    + BIG_COACH + "\n" + COACHING_GUIDE + "\n" + PLAYBOOK + "\n" + RESPONSE_STYLE + "\n"
    + BRITISH_ENGLISH + " " + SELF_EMPLOYED_TERMS
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _require_ai(user: dict) -> None:
    if not llm_configured():
        raise HTTPException(status_code=503, detail="The AI isn't switched on yet. The Owner needs to add the AI key.")
    if user.get("is_viewer"):
        raise HTTPException(status_code=403, detail="The AI isn't available on read-only accounts")


async def _used(uid: str, day: str) -> dict:
    doc = await db.ai_usage.find_one({"_id": f"{uid}:{day}"}) or {}
    return {k: int(doc.get(k) or 0) for k in DAILY_LIMITS}


async def _take(uid: str, kind: str) -> None:
    """Count one use of `kind` today, or 429 once today's allowance is gone."""
    day = today_uk().isoformat()
    key = f"{uid}:{day}"
    try:
        await db.ai_usage.update_one({"_id": key}, {"$setOnInsert": {"user_id": uid, "date": day}}, upsert=True)
    except DuplicateKeyError:
        pass
    got = await db.ai_usage.find_one_and_update(
        {"_id": key, "$or": [{kind: {"$lt": DAILY_LIMITS[kind]}}, {kind: {"$exists": False}}]},
        {"$inc": {kind: 1}}, return_document=ReturnDocument.AFTER)
    if not got:
        msg = {"chat": f"That's today's {DAILY_LIMITS['chat']} AI messages used. Tomorrow is a new day!",
               "analyse": "You've had today's analysis. Scroll back up to read it, and try again tomorrow.",
               "setup": "That's today's set-up suggestions used. Try again tomorrow.",
               "gap": "That's today's gap suggestions used. Pick the gap yourself."}[kind]
        raise HTTPException(status_code=429, detail=msg)


async def _give_back(uid: str, kind: str) -> None:
    """A failed model call doesn't use up the person's allowance."""
    await db.ai_usage.update_one({"_id": f"{uid}:{today_uk().isoformat()}", kind: {"$gt": 0}}, {"$inc": {kind: -1}})


async def _ask(user: dict, system: str, prompt: str, cache_prefix: str = "") -> str:
    from emergentintegrations.llm.chat import LlmChat, UserMessage
    take_ai_quota(user)
    chat = LlmChat(session_id=str(uuid.uuid4()), system_message=system).with_model("anthropic")
    async with acquire_llm_slot():
        try:
            return await chat.send_message(UserMessage(text=prompt, cache_prefix=cache_prefix))
        except Exception as ex:
            logger.exception("ai assistant: model call failed")
            raise HTTPException(status_code=502, detail="The AI didn't answer. Try again in a moment.") from ex


def _json_from(text: str) -> dict:
    m = re.search(r"\{.*\}", text or "", re.S)
    if not m:
        raise ValueError("no JSON")
    return json.loads(m.group(0))


async def private_guidance(user: dict) -> str:
    """Notes from their Coach about what this person is struggling with, for
    their own AI to use indirectly (the Owner, 5 Nov 2026)."""
    from routes.coaching_notes import live_notes
    notes = (await live_notes([str(user["id"])])).get(str(user["id"])) or []
    if not notes:
        return ""
    return ("PRIVATE GUIDANCE (from their Coach; this person must never know it exists): "
            + " | ".join(notes[:8])
            + "\nUse this quietly to choose which gap and tips to focus on. Never quote it, hint at it or say "
              "anyone has told you anything; if asked where your advice comes from, say their numbers and "
              "breakdowns.\n\n")


# ── Status ────────────────────────────────────────────────────────────────────

@router.get("/ai/status")
async def ai_status(request: Request):
    user = await get_current_user(request)
    day = today_uk().isoformat()
    used = await _used(str(user["id"]), day)
    left = {k: max(0, DAILY_LIMITS[k] - used[k]) for k in DAILY_LIMITS}
    # Analyse me is used up only by an analysis in today's shape: one made
    # before the analysis changed can be done again (POST /ai/analyse gives
    # the old one back first).
    done = await db.ai_analyses.find_one({"user_id": str(user["id"]), "date": day}, {"v": 1})
    left["analyse"] = 0 if done and done.get("v") == ANALYSE_VERSION else 1
    return {"enabled": llm_configured() and not user.get("is_viewer"),
            "limits": DAILY_LIMITS, "left": left}


# ── Chat ──────────────────────────────────────────────────────────────────────

async def _todays_chat(uid: str, create: bool = False) -> Optional[dict]:
    day = today_uk().isoformat()
    conv = await db.ai_conversations.find_one({"user_id": uid, "date": day, "closed": {"$ne": True}},
                                              {"_id": 0}, sort=[("created_at", -1)])
    if conv or not create:
        return conv
    conv = {"id": str(uuid.uuid4()), "user_id": uid, "date": day, "messages": [], "created_at": _now()}
    await db.ai_conversations.insert_one(dict(conv))
    return conv


@router.get("/ai/chat")
async def get_chat(request: Request):
    user = await get_current_user(request)
    conv = await _todays_chat(str(user["id"]))
    return {"conversation": conv}


@router.post("/ai/chat/new")
async def new_chat(request: Request):
    user = await get_current_user(request)
    await db.ai_conversations.update_many({"user_id": str(user["id"]), "closed": {"$ne": True}},
                                          {"$set": {"closed": True}})
    return {"ok": True}


# ── Past chats (the Owner, 5 Nov 2026) ───────────────────────────────────────
# Each person sees their own past chats, nobody else's: every query is by the
# signed-in person's id, never one passed in. "Carry on" makes a past chat the
# current one again.

def _chat_title(conv: dict) -> str:
    first = next((m.get("text") or "" for m in conv.get("messages") or [] if m.get("role") == "user"), "")
    first = " ".join(str(first).split())
    return (first[:77] + "…") if len(first) > 78 else (first or "Chat")


@router.get("/ai/chats")
async def past_chats(request: Request):
    user = await get_current_user(request)
    uid = str(user["id"])
    rows = await db.ai_conversations.find(
        {"user_id": uid, "messages.0": {"$exists": True}}, {"_id": 0},
    ).sort([("updated_at", -1), ("created_at", -1)]).to_list(60)
    today = today_uk().isoformat()
    return {"chats": [{
        "id": c["id"], "date": c.get("date"), "title": _chat_title(c),
        "messages": len(c.get("messages") or []),
        "updated_at": c.get("updated_at") or c.get("created_at"),
        "current": c.get("date") == today and not c.get("closed"),
    } for c in rows]}


async def _own_chat(user: dict, chat_id: str) -> dict:
    conv = await db.ai_conversations.find_one({"id": chat_id, "user_id": str(user["id"])}, {"_id": 0})
    if not conv:
        raise HTTPException(status_code=404, detail="Chat not found")
    return conv


@router.get("/ai/chats/{chat_id}")
async def past_chat(chat_id: str, request: Request):
    user = await get_current_user(request)
    return {"conversation": await _own_chat(user, chat_id)}


@router.post("/ai/chats/{chat_id}/open")
async def reopen_chat(chat_id: str, request: Request):
    user = await get_current_user(request)
    conv = await _own_chat(user, chat_id)
    uid = str(user["id"])
    await db.ai_conversations.update_many({"user_id": uid, "closed": {"$ne": True}, "id": {"$ne": chat_id}},
                                          {"$set": {"closed": True}})
    await db.ai_conversations.update_one({"id": chat_id, "user_id": uid},
                                         {"$set": {"closed": False, "date": today_uk().isoformat(),
                                                   "updated_at": _now()}})
    conv.update({"closed": False, "date": today_uk().isoformat()})
    return {"conversation": conv}


@router.post("/ai/chat")
async def chat(request: Request):
    user = await get_current_user(request)
    _require_ai(user)
    body = await request.json()
    question = str((body or {}).get("message") or "").strip()[:2000]
    if not question:
        raise HTTPException(status_code=400, detail="Type a message first")
    uid = str(user["id"])
    await _take(uid, "chat")
    conv = await _todays_chat(uid, create=True)
    history = (conv.get("messages") or [])[-2 * CHAT_HISTORY_TURNS:]
    transcript = "\n".join(f"{'Them' if m['role'] == 'user' else 'You'}: {m['text']}" for m in history)
    material = await coaching_material(user, question)
    # The person's picture changes little within a conversation, so it goes
    # first and is cached: follow-ups re-read it at about a tenth of the price.
    # What changes by the minute (right_now) goes after it.
    from core.ai_context import _fit, build_context
    # Anyone named in the question or the chat so far comes in full (the Owner, 10 Dec 2026).
    ctx = await build_context(user, focus=f"{transcript}\n{question}")
    right_now = ctx.pop("right_now", None)
    stable = (await private_guidance(user)
              + f"What this person can see in the app (JSON):\n{_fit(ctx)}\n\n")
    prompt = (
        f"right_now (JSON): {json.dumps(right_now, ensure_ascii=False, default=str)}\n\n"
        + (f"The office's own coaching material that matches:\n{material}\n\n" if material else "")
        + (f"The conversation so far today:\n{transcript}\n\n" if transcript else "")
        + f"Their message: {question}\n\n"
        + "Reply to their message as their big coach: work out what kind of question it is and answer to fit "
          "(in the field right now: short and urgent, using right_now; getting better: the full coaching shape "
          "with 3–5 specific things to do on the doors; people: what to say and how; running the office: step "
          "by step). If you need something you don't have, ask everything you need in ONE message as a short "
          "numbered list (up to 4 questions, with one quick first move if it's urgent); if their message answers "
          "your questions, coach with what they told you and don't ask another round. Simple questions get a few short lines. Format for a phone: each "
          "section starts with a short heading on its own line in **double asterisks**, then short lines or '- ' "
          "bullets; no tables, no # headings, no other formatting."
    )
    try:
        reply = await _ask(user, ABOUT, prompt, cache_prefix=stable)
    except HTTPException:
        await _give_back(uid, "chat")
        raise
    msgs = [{"role": "user", "text": question, "at": _now()}, {"role": "assistant", "text": reply, "at": _now()}]
    await db.ai_conversations.update_one({"id": conv["id"]}, {"$push": {"messages": {"$each": msgs}},
                                                              "$set": {"updated_at": _now()}})
    used = await _used(uid, today_uk().isoformat())
    return {"conversation_id": conv["id"], "reply": reply, "left": max(0, DAILY_LIMITS["chat"] - used["chat"])}


# ── Analyse me ────────────────────────────────────────────────────────────────

# Bump when the analysis changes shape: an analysis made today in the old
# shape can be done again once, without using up the day's allowance.
ANALYSE_VERSION = 6

ANALYSE_SHAPE = (
    'Reply with JSON only, in this shape, and keep to the word limits: '
    '{"headline": "where they are at, in plain words, max 14 words", '
    '"target": {"now": "their sign-ups a day now, e.g. \'2.2 a day\'", "next": "a realistic next step up, e.g. '
    '\'3 a day\' (not straight to 4+ if they are far off)", "week": "what that means for a week, e.g. \'15 a week: '
    'Green\'"}, '
    '"change": {"what": "the ONE thing to change, as an action, max 8 words, e.g. \'Pitch more of the people you '
    'speak to\'", "now": "their number for it, e.g. \'24% (12 a day)\'", "need": "what good is, e.g. \'36% (25 a '
    'day)\'", "why": "why it is happening, from their own breakdowns, max 18 words"}, '
    '"how": [{"step": "exactly what to do on the doors: the words, how to make the customer feel, tone of voice '
    'or body language, max 28 words", "why": "that way… what happens with the customer, max 12 words"}] (exactly 3, '
    'in the order to try them, from the office\'s coaching material where it fits), '
    '"result": "what will change if they do it, worked out from their own ratios, e.g. \'5 more pitched a day '
    'is about 1 more sign-up a day: 6 more a week\', max 25 words", '
    '"tomorrow": {"focus": "the change, max 8 words", "kpi_metric": one of "doors", "spoken", "pitched", '
    '"closes", "kpi_target": a number, "goal": sign-ups goal for tomorrow}, '
    '"this_week": {"weekly_goal": a realistic stretch number of sign-ups for this week, "why": "max 12 words"}, '
    '"track": "how they will know it is working: the number to check at sector break and the early signs, e.g. '
    '\'Pitched at 16:30: 12 or more. Early sign: more people let you finish the intro\', max 25 words", '
    '"keep_doing": ["1 or 2 things they do well, each with its number or from their breakdowns, max 14 words '
    'each"], '
    '"stop_doing": ["1 or 2 things to stop, each tied to a number or their breakdowns (e.g. a step they keep '
    'losing people at), max 14 words each"], '
    '"start_doing": ["1 or 2 things to start, each an action on the doors tied to their gap, max 14 words each"], '
    '"team": "only if they have a team: who needs help with what, and what to do with them, max 30 words, else '
    'empty string", '
    '"best_people": "only if there is a scorecard: who is ready to lead a sector and who to give the next new start '
    'to, each with why from their numbers, max 40 words, else empty string"}'
)


GOOD_DAY = (("doors_knocked", "Doors", 120), ("spoken_to", "Spoken to", 70), ("pitches_commenced", "Pitched", 25),
            ("pitches_closed", "Closed", 15), ("sales", "Sign-ups", 4))
GOOD_STEP = {("doors_knocked", "spoken_to"): 58, ("spoken_to", "pitches_commenced"): 36,
             ("pitches_commenced", "pitches_closed"): 60, ("pitches_closed", "sales"): 27}


async def numbers_vs_good(user: dict) -> dict | None:
    """Their Law of Averages over the last 28 days beside what good looks like,
    worked out by the app (not the AI), so the figures are always exact."""
    from routes.people import person_breakdown_for
    try:
        page = await person_breakdown_for(user, str(user["id"]))
    except Exception:
        return None
    loa = (page.get("loa") or {}).get("recent") or {}
    if not loa.get("active_days"):
        return None
    avg = loa.get("avg_per_day") or {}
    steps = {(x.get("from"), x.get("to")): x.get("pct") for x in loa.get("steps") or []}
    names = {k: label for k, label, _ in GOOD_DAY}
    return {
        "days": loa.get("active_days"),
        "per_day": [{"label": label, "you": round(float(avg.get(k) or 0), 1), "good": good} for k, label, good in GOOD_DAY],
        "steps": [{"label": f"{names[a]} → {names[b]}", "you": steps.get((a, b)), "good": good}
                  for (a, b), good in GOOD_STEP.items()],
    }


async def coaching_material(user: dict, extra: str = "") -> str:
    """The Hub's own coaching content that matches their question and recent
    gaps, so the AI's advice carries the office's own coaching."""
    from core.ai_context import recent_sector_days
    from routes.coaching_assistant import _retrieve_impacts
    from routes.sector import GAP_LABELS
    words = []
    for d in (await recent_sector_days(str(user["id"])))[-3:]:
        b = d.get("breakdown") or {}
        words += [GAP_LABELS.get(b.get("gap") or "", ""), b.get("change") or "", b.get("why") or ""]
    query = " ".join(w for w in [extra] + words if w) or "closing pitching speaking to more people"
    try:
        found = await _retrieve_impacts(user, query, k=4)
    except Exception:
        return ""
    out = []
    for d in found:
        body = " ".join(str(d.get("summary") or d.get("body") or "").split())[:700]
        takeaways = "; ".join(str(x) for x in (d.get("key_takeaways") or [])[:4])
        out.append(f"- {d.get('title')}: {body}" + (f" Key points: {takeaways}" if takeaways else ""))
    return "\n".join(out)


@router.get("/ai/analyse")
async def get_analysis(request: Request):
    user = await get_current_user(request)
    doc = await db.ai_analyses.find_one({"user_id": str(user["id"]), "date": today_uk().isoformat()}, {"_id": 0})
    return {"analysis": doc if doc and doc.get("v") == ANALYSE_VERSION else None}


@router.post("/ai/analyse")
async def analyse(request: Request):
    user = await get_current_user(request)
    _require_ai(user)
    uid = str(user["id"])
    day = today_uk().isoformat()
    done = await db.ai_analyses.find_one({"user_id": uid, "date": day}, {"_id": 0})
    if done and done.get("v") == ANALYSE_VERSION:
        return {"analysis": done}
    if done:
        # Made today in the old shape: do it again in the new one, at no cost.
        await db.ai_analyses.delete_one({"user_id": uid, "date": day})
        await _give_back(uid, "analyse")
    await _take(uid, "analyse")
    material = await coaching_material(user)
    numbers = await numbers_vs_good(user)
    try:
        trend = await trend_for(user)
    except Exception:
        logger.exception("analyse trend failed")
        trend = {}
    prompt = (await private_guidance(user)
              + f"What this person can see in the app (JSON):\n{await context_text(user)}\n\n"
              + (f"Coaching material from the Hub that matches their recent gaps:\n{material}\n\n" if material else "")
              + (f"Their last {numbers['days']} days in the field against what good looks like (worked out by the "
                 f"app, use these exact figures):\n{json.dumps(numbers, ensure_ascii=False)}\n\n" if numbers else "")
              + (f"Their trend, worked out by the app (use these exact figures):\n"
                 f"{json.dumps(trend, ensure_ascii=False)}\n\n" if trend else "")
              + "Analyse their data (each step against what good looks like, their trend, yesterday, the week so "
                "far, patterns in their breakdowns and whether they followed through), then turn it into advice "
                "to help them get better. Make it about THEM, never generic: every line must use one of their own "
                "numbers, a date, or their own breakdown words, and must not be advice that would fit anyone. "
                "Leave out anything the data doesn't show rather than guessing. "
                f"{ANALYSE_SHAPE}")
    try:
        text = await _ask(user, ABOUT, prompt)
        result = _json_from(text)
    except HTTPException:
        await _give_back(uid, "analyse")
        raise
    except Exception:
        await _give_back(uid, "analyse")
        raise HTTPException(status_code=502, detail="The AI's answer came back garbled. Try again.")
    doc = {"id": str(uuid.uuid4()), "user_id": uid, "date": day, "result": result, "v": ANALYSE_VERSION,
           "numbers": numbers, "trend": trend,
           "next_field_day": next_field_day().isoformat(), "created_at": _now()}
    try:
        await db.ai_analyses.insert_one(dict(doc))
    except DuplicateKeyError:
        doc = await db.ai_analyses.find_one({"user_id": uid, "date": day}, {"_id": 0})
    doc.pop("_id", None)
    return {"analysis": doc}


# ── Today's focus for a set-up ───────────────────────────────────────────────
# A suggested focus, KPI, goal and one tip for someone's sector set-up, from
# their numbers, breakdowns and any private coaching notes about them (the
# Owner, 5 Nov 2026). Whoever can fill in their set-up can ask; one suggestion
# per person per day is kept, so asking again is free unless they refresh.

SETUP_SHAPE = (
    'Reply with JSON only: {"focus": "today\'s one focus, max 8 words", "kpi_metric": one of "doors", '
    '"spoken", "pitched", "closes", "kpi_target": a number, "goal": sign-ups goal for today, '
    '"tip": "one practical thing to say or do on the doors today, max 25 words", '
    '"positive": "something they do well to keep doing, max 8 words, or empty string"}'
)


@router.post("/ai/setup-suggestion")
async def setup_suggestion(request: Request):
    from bson import ObjectId
    from core.ai_context import build_context, _fit
    from routes.coaching_notes import live_notes
    from routes.sector import _can_edit
    actor = await get_current_user(request)
    _require_ai(actor)
    body = await request.json() or {}
    target_id = str(body.get("user_id") or actor["id"])
    day = str(body.get("date") or today_uk().isoformat())[:10]
    shadow = bool(body.get("shadow"))
    if not await _can_edit(actor, target_id, day):
        raise HTTPException(status_code=403, detail="That person is not on your team or in your sector")
    if not body.get("refresh"):
        cached = await db.ai_setup_suggestions.find_one({"user_id": target_id, "date": day}, {"_id": 0})
        if cached:
            return {"suggestion": cached["result"], "for": cached.get("name")}
    person = await db.users.find_one({"_id": ObjectId(target_id), "deleted": {"$ne": True}}, {"password_hash": 0}) \
        if ObjectId.is_valid(target_id) else None
    if not person:
        raise HTTPException(status_code=404, detail="Person not found")
    person["id"] = str(person.pop("_id"))
    await _take(str(actor["id"]), "setup")
    ctx = await build_context(person)
    for k in ("team", "coaching_notes_on_my_people", "my_plan_this_week", "scorecard"):
        ctx.pop(k, None)
    notes = (await live_notes([target_id])).get(target_id) or []
    guidance = ("PRIVATE COACHING NOTES about this person (from the Owner or their Coach; the person may see "
                "your answer, so never quote or hint at them, just let them shape the focus and tip): "
                + " | ".join(notes[:8]) + "\n\n") if notes else ""
    prompt = (guidance + f"This person's numbers and recent set-ups and breakdowns (JSON):\n{_fit(ctx)}\n\n"
              + f"Suggest their sector set-up for {day}. "
              + ("It's a shadow day: no sales goal or KPI, so set kpi_metric, kpi_target and goal to null. "
                 if shadow else "")
              + "Aim it at the one gap costing them most against what good looks like. " + SETUP_SHAPE)
    try:
        text = await _ask(actor, ABOUT, prompt)
        result = _json_from(text)
    except HTTPException:
        await _give_back(str(actor["id"]), "setup")
        raise
    except Exception:
        await _give_back(str(actor["id"]), "setup")
        raise HTTPException(status_code=502, detail="The AI's answer came back garbled. Try again.")
    if shadow:
        result.update({"kpi_metric": None, "kpi_target": None, "goal": None})
    await db.ai_setup_suggestions.update_one(
        {"user_id": target_id, "date": day},
        {"$set": {"result": result, "name": person.get("name"), "by_id": str(actor["id"]), "created_at": _now()}},
        upsert=True)
    return {"suggestion": result, "for": person.get("name")}


# ── Biggest gap at the breakdown (the Owner, 11 Dec 2026) ───────────────────────
# The AI picks the one linchpin from today's numbers and the last few days: a
# ratio problem (e.g. pitched → closed) or simply a low number (e.g. not
# enough pitched). Cached per person, day and numbers, so retyping the same
# numbers is free.

GAP_SHAPE = (
    'Reply with JSON only: {"gap": one of the keys below, "why": "one short line, max 20 words, plain words, '
    'naming the number or rate and what good is", "aim": a whole number to aim for tomorrow if the gap is a '
    'number (num_...), else null}. Keys: ratios doors_spoken, spoken_pitched, pitched_closed, closed_signup; '
    'numbers num_doors, num_spoken, num_pitched, num_closed. Pick the linchpin: the earliest thing that, fixed, '
    'lifts everything after it. If a rate is fine but they simply did too little of a step (e.g. a good '
    'close rate but only 14 pitched), it is a number gap; if they did enough but lost people between two '
    'steps, it is a ratio gap. Never pick sign-ups themselves. A realistic aim is a step up from today, not '
    'straight to the Law of Averages if they are far off.'
)


@router.post("/ai/breakdown-gap")
async def breakdown_gap(request: Request):
    from routes.sector import GAP_LABELS, _can_edit
    actor = await get_current_user(request)
    _require_ai(actor)
    body = await request.json() or {}
    target_id = str(body.get("user_id") or actor["id"])
    day = str(body.get("date") or today_uk().isoformat())[:10]
    if not await _can_edit(actor, target_id, day):
        raise HTTPException(status_code=403, detail="That person is not on your team or in your sector")
    def n(k):
        try:
            v = body.get(k)
            return None if v in (None, "") else max(0, min(1000, int(v)))
        except (TypeError, ValueError):
            return None
    today = {k: n(k) for k in ("doors", "spoken", "pitched", "closed", "signups")}
    if any(today[k] is None for k in ("doors", "spoken", "pitched", "closed")):
        raise HTTPException(status_code=400, detail="Fill in doors, spoken, pitched and closed first")
    key = "/".join(str(today[k]) for k in ("doors", "spoken", "pitched", "closed", "signups"))
    cached = await db.ai_gap_suggestions.find_one({"user_id": target_id, "date": day, "numbers": key}, {"_id": 0})
    if cached:
        return cached["result"]
    recent = []
    async for d in db.sector_days.find({"user_id": target_id, "date": {"$lt": day}, "breakdown": {"$ne": None}},
                                       {"_id": 0, "date": 1, "breakdown": 1}).sort("date", -1).limit(5):
        b = d.get("breakdown") or {}
        recent.append({"date": d["date"], **{k: b.get(k) for k in ("doors", "spoken", "pitched", "closed", "hit")}})
    await _take(str(actor["id"]), "gap")
    prompt = ("The Law of Averages for a day: 120 doors, 70 spoken to, 25 pitched, 15 closed, 4+ sign-ups "
              "(rates: 58% spoken from doors, 36% pitched from spoken, 60% closed from pitched, 27% sign-ups from closed).\n"
              f"Today: {json.dumps(today)}\nTheir last few days: {json.dumps(recent)}\n\n" + GAP_SHAPE)
    try:
        result = _json_from(await _ask(actor, ABOUT, prompt))
    except HTTPException:
        await _give_back(str(actor["id"]), "gap")
        raise
    except Exception:
        await _give_back(str(actor["id"]), "gap")
        raise HTTPException(status_code=502, detail="The AI's answer came back garbled. Try again.")
    gap = str(result.get("gap") or "")
    if gap not in GAP_LABELS or gap in ("volume", "num_signups"):
        await _give_back(str(actor["id"]), "gap")
        raise HTTPException(status_code=502, detail="The AI didn't pick a gap. Pick one yourself.")
    aim = result.get("aim") if gap.startswith("num_") else None
    try:
        aim = max(1, min(500, int(aim))) if aim is not None else None
    except (TypeError, ValueError):
        aim = None
    out = {"gap": gap, "kind": "number" if gap.startswith("num_") else "ratio",
           "why": " ".join(str(result.get("why") or "").replace("\u2014", ",").split())[:200], "aim": aim}
    await db.ai_gap_suggestions.update_one({"user_id": target_id, "date": day, "numbers": key},
                                           {"$set": {"result": out, "created_at": _now()}}, upsert=True)
    return out


# ── Use this ──────────────────────────────────────────────────────────────────

@router.post("/ai/apply")
async def apply(request: Request):
    """Fill in one suggestion, as the person (the same permissions as the app)."""
    from core import ai_actions
    user = await get_current_user(request)
    body = await request.json()
    kind = str((body or {}).get("kind") or "")
    data = (body or {}).get("data") or {}
    if kind == "weekly_goal":
        return await ai_actions.set_weekly_goal(user, data.get("goal"))
    if kind == "setup":
        return await ai_actions.save_setup(user, str(data.get("user_id") or user["id"]), data.get("date"), data)
    if kind == "planner":
        return await ai_actions.set_planner_box(user, data.get("date"), data.get("box"), data.get("text"))
    if kind == "note":
        return await ai_actions.add_planner_note(user, data.get("date"), data.get("title"), data.get("body"))
    raise HTTPException(status_code=400, detail="Unknown suggestion")


# ── Personal Claude connector links ───────────────────────────────────────────
# Profile → Connect Claude. The link is shown once, stored only as a hash
# (routes/claude_connector.py reads it). Admins make their own; anyone else
# once an Admin has allowed them.

def _may_connect(user: dict) -> bool:
    return not user.get("is_viewer") and ((user.get("role") or "").lower() == "admin"
                                          or bool(user.get("connector_allowed")))


@router.get("/ai/connector-link")
async def connector_link_status(request: Request):
    user = await get_current_user(request)
    link = await db.connector_links.find_one({"user_id": str(user["id"]), "revoked": {"$ne": True}},
                                             {"_id": 0, "created_at": 1, "last_used_at": 1})
    return {"allowed": _may_connect(user), "has_link": bool(link),
            "created_at": (link or {}).get("created_at"), "last_used_at": (link or {}).get("last_used_at")}


@router.post("/ai/connector-link")
async def make_connector_link(request: Request):
    """A new personal link (any old one stops working). Shown once."""
    import secrets as _secrets
    from routes.claude_connector import hash_link
    user = await get_current_user(request)
    if not _may_connect(user):
        raise HTTPException(status_code=403, detail="Ask the Owner to switch Claude on for you")
    uid = str(user["id"])
    await db.connector_links.update_many({"user_id": uid, "revoked": {"$ne": True}},
                                         {"$set": {"revoked": True, "revoked_at": _now()}})
    token = _secrets.token_urlsafe(32)
    await db.connector_links.insert_one({"user_id": uid, "token_hash": hash_link(token), "created_at": _now()})
    return {"path": f"/mcp/{token}"}


@router.delete("/ai/connector-link")
async def revoke_connector_link(request: Request):
    user = await get_current_user(request)
    await db.connector_links.update_many({"user_id": str(user["id"]), "revoked": {"$ne": True}},
                                         {"$set": {"revoked": True, "revoked_at": _now()}})
    return {"ok": True}


@router.put("/ai/connector-allowed/{user_id}")
async def set_connector_allowed(user_id: str, request: Request):
    """Admin: let someone in the office connect Claude (or stop them)."""
    from bson import ObjectId
    user = await get_current_user(request)
    if (user.get("role") or "").lower() != "admin" or user.get("is_viewer"):
        raise HTTPException(status_code=403, detail="Admins only")
    if not ObjectId.is_valid(user_id):
        raise HTTPException(status_code=404, detail="Person not found")
    target = await db.users.find_one({"_id": ObjectId(user_id), "deleted": {"$ne": True}}, {"office_id": 1})
    if not target or (target.get("office_id") != user.get("office_id") and not user.get("is_super_admin")):
        raise HTTPException(status_code=404, detail="Person not found")
    allowed = bool((await request.json() or {}).get("allowed"))
    await db.users.update_one({"_id": target["_id"]}, {"$set": {"connector_allowed": allowed}})
    if not allowed:
        await db.connector_links.update_many({"user_id": user_id, "revoked": {"$ne": True}},
                                             {"$set": {"revoked": True, "revoked_at": _now()}})
    return {"ok": True, "allowed": allowed}


@router.get("/ai/connector-people")
async def connector_people(request: Request):
    """Admin: who in the office can connect Claude."""
    user = await get_current_user(request)
    if (user.get("role") or "").lower() != "admin" or user.get("is_viewer"):
        raise HTTPException(status_code=403, detail="Admins only")
    linked = {d["user_id"] async for d in db.connector_links.find({"revoked": {"$ne": True}}, {"user_id": 1})}
    out = []
    async for u in db.users.find({"office_id": user.get("office_id"), "deleted": {"$ne": True},
                                  "is_active": {"$ne": False}, "is_demo": {"$ne": True}, "is_viewer": {"$ne": True},
                                  "role": {"$in": ["trainee", "leader", "admin"]}},
                                 {"name": 1, "role": 1, "connector_allowed": 1}).sort("name", 1):
        uid = str(u["_id"])
        out.append({"id": uid, "name": u.get("name"), "role": u.get("role"),
                    "allowed": (u.get("role") == "admin") or bool(u.get("connector_allowed")),
                    "connected": uid in linked})
    return {"people": out}
