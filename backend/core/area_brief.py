"""Area briefs: a short read on a postcode sector before the team knocks it
(the Owner, 15 Dec 2026).

Under a sector's postcode (Plan sectors and the sector set-up) the team sees a
2–3 line summary, with "More" for the full brief:

  who       who lives there: households, renting, house prices, deprivation
  milkmen   doorstep milk already in the area (McQueens, an old local round…)
  doors     what that means on the doors, in the office's own terms

How it's made:
  1. postcodes.io (free, no key) says which ward and neighbourhoods (MSOA/LSOA)
     the sector's postcodes sit in, so the search starts from the right place;
  2. Claude searches the web (Census 2021, deprivation, local milkmen) and
     writes the brief as JSON; the sources are the pages the search returned;
  3. it's saved per office per sector ("HX6 2") for 6 months, so going back to
     an area costs nothing. An Admin can refresh it.

It's made automatically the first time a sector's postcode is on screen, not by
anyone's tap, so it doesn't use anyone's AI quota; instead an office makes at
most DAILY_CAP new briefs a day. A failed attempt isn't retried for an hour.

The team's own notes ("lots of McQueens bottles on Pye Nest") are kept with the
sector and fed into the next brief, where they count for more than the web.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import uuid
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Optional

from core.app_time import APP_TZ
from core.areas import clean_pc, postcode_sector
from core.brand import BRITISH_ENGLISH, SELF_EMPLOYED_TERMS

logger = logging.getLogger(__name__)

KEEP_DAYS = 180
DAILY_CAP = 20
MAX_NOTE = 400
MAX_NOTES = 40
MAX_SEARCHES = 6
# Bump when the brief's style changes: older briefs are remade on their next view.
STYLE = 2
POSTCODES_IO = "https://api.postcodes.io/postcodes"

_running: dict[str, asyncio.Task] = {}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def brief_key(pc) -> str:
    """The postcode sector a brief is for: 'hx6 2ab' → 'HX6 2', 'HX6 2' stays.
    A bare district ('HX6') is too big an area for one brief: ''."""
    s = clean_pc(pc)
    if re.fullmatch(r"[A-Z]{1,2}\d[A-Z\d]? \d", s):
        return s
    return postcode_sector(s)


def is_fresh(doc: Optional[dict], now: Optional[datetime] = None) -> bool:
    if not doc or doc.get("status") != "ready" or not doc.get("made_at"):
        return False
    if int(doc.get("style") or 1) < STYLE:
        return False
    try:
        made = datetime.fromisoformat(doc["made_at"])
    except (TypeError, ValueError):
        return False
    return (now or _now()) - made < timedelta(days=KEEP_DAYS)


# ── 1. where the sector is (postcodes.io) ──────────────────────────────────

def summarise_postcodes(key: str, results: list[dict]) -> dict:
    """postcodes.io results → the sector's ward(s), neighbourhoods and centre.
    Only postcodes really in the sector count ('HX6 2…', not 'HX6 20…')."""
    rows = [r for r in (results or []) if postcode_sector(r.get("postcode")) == key]
    if not rows:
        return {"found": False, "key": key}
    wards = Counter(r.get("admin_ward") for r in rows if r.get("admin_ward"))
    msoas = Counter(r.get("msoa") for r in rows if r.get("msoa"))
    msoa_codes = {}
    for r in rows:
        if r.get("msoa") and (r.get("codes") or {}).get("msoa"):
            msoa_codes[r["msoa"]] = r["codes"]["msoa"]
    lats = [r["latitude"] for r in rows if isinstance(r.get("latitude"), (int, float))]
    lngs = [r["longitude"] for r in rows if isinstance(r.get("longitude"), (int, float))]
    first = rows[0]
    return {
        "found": True, "key": key, "postcodes": len(rows),
        "district": first.get("admin_district") or "",
        "region": first.get("region") or "",
        "wards": [w for w, _ in wards.most_common(4)],
        "msoas": [{"name": m, "code": msoa_codes.get(m, "")} for m, _ in msoas.most_common(4)],
        "lsoas": sorted({r.get("lsoa") for r in rows if r.get("lsoa")})[:12],
        "centre": ({"lat": round(sum(lats) / len(lats), 4), "lng": round(sum(lngs) / len(lngs), 4)}
                   if lats and lngs else None),
    }


async def locate(key: str) -> dict:
    """Ask postcodes.io for the sector's postcodes. {"found": False} when none."""
    import httpx
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.get(POSTCODES_IO, params={"q": key, "limit": 100})
        if r.status_code != 200:
            raise RuntimeError(f"postcodes.io answered {r.status_code}")
        data = r.json() or {}
    return summarise_postcodes(key, data.get("result") or [])


# ── 2. the brief (Claude + web search) ─────────────────────────────────────

SYSTEM = (
    "You write area briefs for a team of self-employed Brand Ambassadors (BAs) who knock doors in the UK "
    "signing households up to The Modern Milkman (milk and groceries delivered to the doorstep, ordered "
    "through an app). A brief is read on a phone before the team goes out, so it is short, concrete and "
    "practical.\n\n" + BRITISH_ENGLISH + "\n\n" + SELF_EMPLOYED_TERMS
)


def build_prompt(key: str, loc: dict, notes: list[dict], today: datetime) -> str:
    wards = ", ".join(loc.get("wards") or []) or "unknown"
    msoas = "; ".join(f"{m['name']} ({m['code']})" if m.get("code") else m["name"] for m in loc.get("msoas") or [])
    town = loc.get("district") or ""
    lines = [
        f"Postcode sector: {key}{' (' + town + ')' if town else ''}.",
        f"Local authority: {loc.get('district') or 'unknown'}; region: {loc.get('region') or 'unknown'}.",
        f"It has {loc.get('postcodes')}{'+' if (loc.get('postcodes') or 0) >= 100 else ''} postcodes. Ward(s): {wards}.",
        f"Census neighbourhoods (MSOA): {msoas or 'unknown'}.",
        f"Today is {today.strftime('%A %d %B %Y')}. The team is in the field 13:30–20:00 on weekdays and "
        "10:00–17:00 on Saturdays. Mention the dark only if this area makes it worse (steep, unlit, steps).",
        "",
        "Search the web (use the ward and MSOA names and codes above) for:",
        "1. Who lives there: households and population, household size (living alone vs families), "
        "owning vs renting, house types and prices, age profile if you can find it, and deprivation "
        "(Index of Multiple Deprivation, the council's ward factsheet). Prefer Census 2021, ONS and council sources.",
        "2. Doorstep milk delivery already covering this area: national firms (Milk & More, McQueens Dairies, "
        "Creamline and the like), local dairies and independent milk rounds. Only report ones you can tie to "
        "this area. Don't report on The Modern Milkman's own coverage.",
        "3. Anything practical for walking it: hills, town centre vs housing estates, flats.",
        "",
        "Background for your judgement (the team knows all this already, so don't repeat it back):",
        "- The team's day: 120 doors, 70 spoken to, 25 pitched, 15 closed, 4+ sign-ups. "
        "'Rehash' is the second lap of the sector.",
        "- A sign-up is Silver with a repeat weekly order of £5–£9.99, Gold at £10+. The Round is the "
        "membership add-on. Quality aims: £13+ average order, 75%+ taking The Round.",
        "- Customers must be 18+ and comfortable using the app (check this with older customers).",
        "- Every door still gets knocked: the brief helps plan and set expectations, it never tells "
        "anyone to skip a door or judge a household by how it looks.",
        "- Never invent facts or figures about The Modern Milkman (prices, offers, products). "
        "Don't mention ethnicity, religion or politics.",
    ]
    if notes:
        lines += ["", "What the team has found on the doors here before (trust this over the web):"]
        lines += [f"- {n.get('text', '')}" for n in notes[-15:]]
    lines += [
        "",
        "HOW TO WRITE IT (the Owner, 15 Dec 2026: no info dumps, only what helps a BA on these doors):",
        "- Every point must change what a BA expects or does in THIS area. If it would be true of any "
        "area (the day's targets, knock every door, take a torch in December, the sign-up rules), leave it out.",
        "- No census tables or population totals. Pick the one or two facts that matter on the doors "
        "(e.g. lots of people living alone, lots of renters, an older area, steep streets) and say what they mean.",
        "- Only mention the app check for older customers when the area really is older than usual.",
        "- No caveats about sources, no 'I couldn't find', no 'I'. If nothing useful was found for a section, "
        "leave that list empty, except milkmen: then one line, 'None confirmed: ask at the door who delivers.'",
        "- Plain, short sentences a BA reads in seconds. Each bullet under 25 words.",
        "- Every figure must come from your search results; never guess.",
        "",
        "Reply with ONLY this JSON, no other text:",
        '{"summary": "1–2 short sentences, under 40 words: what this area is like and the one thing to do about it",',
        ' "who": ["at most 3 bullets: who lives there and what it means at the door"],',
        ' "milkmen": ["at most 2 bullets: milkmen already here"],',
        ' "doors": ["at most 4 bullets: specific to this area, what to do differently"]}',
    ]
    return "\n".join(lines)


def _strings(v, cap: int, each: int = 320) -> list[str]:
    if not isinstance(v, list):
        return []
    out = []
    for x in v:
        s = " ".join(str(x or "").split())
        if s:
            out.append(s[:each])
    return out[:cap]


_CITE = re.compile(r"</?(?:antml:)?cite[^>]*>")


def parse_brief(text: str) -> Optional[dict]:
    """The model's JSON → a tidy brief, or None if it isn't usable."""
    t = _CITE.sub("", text or "")
    a, b = t.find("{"), t.rfind("}")
    if a < 0 or b <= a:
        return None
    try:
        raw = json.loads(t[a:b + 1])
    except (ValueError, TypeError):
        return None
    if not isinstance(raw, dict):
        return None
    summary = " ".join(str(raw.get("summary") or "").split())[:300]
    brief = {"summary": summary, "who": _strings(raw.get("who"), 3, 220),
             "milkmen": _strings(raw.get("milkmen"), 2, 220), "doors": _strings(raw.get("doors"), 4, 220)}
    if not summary or not (brief["who"] or brief["doors"]):
        return None
    return brief


async def _ask_claude(prompt: str) -> dict:
    from emergentintegrations.llm.chat import LlmChat, UserMessage
    from core.llm_guard import acquire_llm_slot
    chat = LlmChat(system_message=SYSTEM).with_model("anthropic")
    async with acquire_llm_slot():
        return await chat.send_message_with_search(UserMessage(text=prompt), max_searches=MAX_SEARCHES)


# ── 3. stored per office per sector ────────────────────────────────────────

def _db():
    import database
    return database.db


def _today() -> str:
    return datetime.now(APP_TZ).date().isoformat()


async def made_today(office_id: str) -> int:
    return await _db().area_briefs.count_documents({"office_id": office_id, "started_on": _today()})


async def make(office_id: str, key: str, by: str = "auto") -> dict:
    """Make (or remake) the brief for one sector now. Saves and returns it."""
    db = _db()
    started = _now()
    await db.area_briefs.update_one(
        {"office_id": office_id, "key": key},
        {"$set": {"status": "making", "started_at": started.isoformat(), "started_on": _today(), "made_by": by},
         "$setOnInsert": {"notes": []}},
        upsert=True)
    try:
        loc = await locate(key)
        if not loc.get("found"):
            await db.area_briefs.update_one({"office_id": office_id, "key": key},
                                            {"$set": {"status": "not_found", "error_at": _now().isoformat()}})
            return {"status": "not_found"}
        doc = await db.area_briefs.find_one({"office_id": office_id, "key": key}, {"notes": 1}) or {}
        answer = await _ask_claude(build_prompt(key, loc, doc.get("notes") or [], datetime.now(APP_TZ)))
        brief = parse_brief(answer.get("text") or "")
        if not brief:
            raise RuntimeError("the brief came back in the wrong shape")
        upd = {**brief, "status": "ready", "made_at": _now().isoformat(), "place": loc, "style": STYLE,
               "sources": (answer.get("sources") or [])[:5], "error_at": None}
        await db.area_briefs.update_one({"office_id": office_id, "key": key}, {"$set": upd})
        return upd
    except Exception as ex:  # noqa: BLE001 — a failed brief must never break the sector screen
        logger.warning("area brief %s failed: %s", key, ex)
        await db.area_briefs.update_one({"office_id": office_id, "key": key},
                                        {"$set": {"status": "failed", "error_at": _now().isoformat()}})
        return {"status": "failed"}


def _start(office_id: str, key: str, by: str = "auto") -> None:
    from core.rate_limit import generation_allowed, generation_started
    tag = f"area-brief:{office_id}:{key}"
    if tag in _running and not _running[tag].done():
        return
    if by == "auto":
        if not generation_allowed(tag):
            return
        generation_started(tag)
    task = asyncio.create_task(make(office_id, key, by))
    _running[tag] = task
    task.add_done_callback(lambda _t: _running.pop(tag, None))


def is_running(office_id: str, key: str) -> bool:
    t = _running.get(f"area-brief:{office_id}:{key}")
    return bool(t and not t.done())


async def get_or_start(office_id: str, pc, may_start: bool = True) -> dict:
    """The stored brief for a postcode's sector; starts making one when there
    isn't a fresh one (within the office's daily cap)."""
    key = brief_key(pc)
    if not key:
        return {"key": "", "status": "no_sector"}
    doc = await _db().area_briefs.find_one({"office_id": office_id, "key": key}) or {}
    doc.pop("_id", None)
    fresh = is_fresh(doc)
    if is_running(office_id, key):
        return {**doc, "key": key, "status": "making"}
    if not fresh and may_start and doc.get("status") != "not_found":
        if await made_today(office_id) < DAILY_CAP:
            _start(office_id, key)
            if is_running(office_id, key):
                return {**doc, "key": key, "status": "making"}
        elif not doc.get("status"):
            return {"key": key, "status": "cap", "notes": []}
    if doc.get("status") == "making":   # left over from a restart mid-make
        doc["status"] = "failed" if not doc.get("summary") else "ready"
    return {**doc, "key": key, "status": doc.get("status") or "none"}


async def add_note(office_id: str, pc, text: str, user: dict) -> dict:
    key = brief_key(pc)
    text = " ".join(str(text or "").split())[:MAX_NOTE]
    if not key or not text:
        raise ValueError("A sector postcode and a note are needed")
    note = {"id": uuid.uuid4().hex[:12], "text": text, "by_id": str(user.get("id") or ""),
            "by_name": (user.get("name") or "").split(" ")[0], "at": _now().isoformat()}
    await _db().area_briefs.update_one(
        {"office_id": office_id, "key": key},
        {"$push": {"notes": {"$each": [note], "$slice": -MAX_NOTES}},
         "$setOnInsert": {"status": "none"}},
        upsert=True)
    return note


async def delete_note(office_id: str, pc, note_id: str, user: dict, is_admin: bool) -> bool:
    key = brief_key(pc)
    doc = await _db().area_briefs.find_one({"office_id": office_id, "key": key}, {"notes": 1}) or {}
    note = next((n for n in doc.get("notes") or [] if n.get("id") == note_id), None)
    if not note:
        return False
    if not is_admin and note.get("by_id") != str(user.get("id")):
        raise PermissionError("Only whoever wrote a note, or an Admin, can remove it")
    await _db().area_briefs.update_one({"office_id": office_id, "key": key}, {"$pull": {"notes": {"id": note_id}}})
    return True
