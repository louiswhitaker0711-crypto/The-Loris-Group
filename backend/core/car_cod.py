"""COD in the car (the Owner, 14 Dec 2026).

Most of a COD item's Know can be taught on the drive to the field: talked
through, quizzed out loud, roleplayed. The Do only happens on the doors. So at
12:45 (Monday to Friday; 09:35 on a Saturday) whoever leads a Stage 1 or
Stage 2 BA's bunny hop gets a push: "In the car: teach <name> Day N: <topics>",
opening the car card (app/car-cod.tsx). Tapping Taught there gives the day's
COD items Know. On the drive home (20:05 Monday to Friday, 17:05 Saturday)
they get a second push to grade the day.

Who's learning:
  • Stage 1: a new start on their field days (Days 3-8), the day's Manual page
    → its COD 1 items (core/cod_day_sync.FIELD_TO_COD), less what can only be
    taught on the doors (DOORS_ONLY).
  • Stage 2: anyone with a COD 2 calendar day today (core/cod_calendar), Days
    9-19, with the car part of core/stage2_manual.

Who leads the hop: anyone else on that bunny hop today who isn't one of its
shadows and isn't a new start (Days 1-8) themselves, the same people who can
grade a new start's day (auth.leads_hop_with_hire). The Hub doesn't know who's
in which car, so the push goes to the hop.

Everything here is best-effort and never raises out of a job.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta
from typing import Optional

from core.app_time import APP_TZ

logger = logging.getLogger(__name__)

# COD 1 items that only happen on the doors: nothing to teach in the car.
DOORS_ONLY = {"accurate body positioning"}
STAGE1_DAYS = range(3, 9)   # field days 3-8 (Days 1-2 are the Academy, in the office)
HOP_DAYS = 2                # today and yesterday, so the day can be graded the next morning


def today_iso() -> str:
    return datetime.now(APP_TZ).date().isoformat()


def _first_name(name: str) -> str:
    return (name or "").strip().split(" ")[0] or (name or "")


async def new_start_ids(ids: list[str]) -> set:
    """Who's a new start on Days 1-8 right now."""
    from database import db
    if not ids:
        return set()
    return {str(x["trainee_user_id"]) async for x in db.new_hires.find(
        {"trainee_user_id": {"$in": list(ids)}, "active": True, "current_day": {"$lte": 8}},
        {"_id": 0, "trainee_user_id": 1})}


async def hop_leaders(office_id: Optional[str], learner_id: str, dates: list[str]) -> list[str]:
    """Everyone else on the learner's bunny hop on any of `dates`: not its
    shadows, not a new start themselves."""
    from database import db
    out: list[str] = []
    q = {"date": {"$in": dates}, "hops.member_ids": learner_id}
    if office_id:
        q["office_id"] = office_id
    async for sec in db.sectors.find(q, {"_id": 0, "hops": 1}):
        for hop in sec.get("hops") or []:
            ids = [str(i) for i in (hop.get("member_ids") or [])]
            if learner_id not in ids:
                continue
            shadows = {str(i) for i in (hop.get("shadow_ids") or [])}
            out += [i for i in ids if i != learner_id and i not in shadows]
    out = list(dict.fromkeys(out))
    ns = await new_start_ids(out)
    return [i for i in out if i not in ns]


async def leads_hop(me_id: str, learner_id: str, office_id: Optional[str]) -> bool:
    today = datetime.now(APP_TZ).date()
    dates = [(today - timedelta(days=i)).isoformat() for i in range(HOP_DAYS)]
    return str(me_id) in await hop_leaders(office_id, str(learner_id), dates)


# ── Stage 1 ────────────────────────────────────────────────────────────────

async def stage1_items(hire: dict) -> list[dict]:
    """A new start's car topics for their current field day: the COD 1 items
    linked to that day's Manual rows, in the Manual's order, less doors-only."""
    from database import db
    from core.cod_day_sync import FIELD_TO_COD
    from core.cod_ticks import norm, office_modules
    day = int(hire.get("current_day") or 0)
    if day not in STAGE1_DAYS:
        return []
    office = hire.get("office_id")
    rows = await db.training_manual.find({"office_id": office, "day_number": day},
                                         {"_id": 0, "topic": 1, "category": 1, "sequence": 1}).sort("sequence", 1).to_list(100)
    if not rows:  # an office still on the shared Manual
        rows = await db.training_manual.find({"day_number": day, "office_id": {"$in": [None, ""]}},
                                             {"_id": 0, "topic": 1, "category": 1, "sequence": 1}).sort("sequence", 1).to_list(100)
    names: list[str] = []
    for r in rows:
        topic = (r.get("topic") or "").strip()
        for item in FIELD_TO_COD.get(topic, []) or ([topic] if r.get("category") == "COD" else []):
            if item not in names:
                names.append(item)
    if not names:
        return []
    by_name = {norm(m.get("topic")): m for m in await office_modules(office, (1,))}
    out = []
    for n in names:
        m = by_name.get(norm(n))
        if not m or norm(n) in DOORS_ONLY:
            continue
        wgll = m.get("what_good_looks_like") or []
        prompts = m.get("assessment_prompts") or {}
        talk = (m.get("trainee_content") or "").split("\n\n")[0].strip()
        out.append({"module_id": m["id"], "topic": m.get("topic") or n, "talk": talk,
                    "wgll": wgll if isinstance(wgll, list) else [str(wgll)],
                    "ask": prompts.get("knowledge") or ""})
    return out


# ── Who's learning today ───────────────────────────────────────────────────

async def learner(user_id: str, on: str) -> Optional[dict]:
    """What `user_id` learns on `on`: Stage 1 (new start, field days) or
    Stage 2 (a COD 2 calendar day). None if neither."""
    from database import db
    from core import cod_calendar as cal
    from core import stage2_manual as s2
    hire = await db.new_hires.find_one({"trainee_user_id": user_id, "active": True},
                                       {"_id": 0, "id": 1, "current_day": 1, "office_id": 1, "name": 1})
    if hire and int(hire.get("current_day") or 0) in STAGE1_DAYS:
        items = await stage1_items(hire)
        if items:
            return {"stage": 1, "day": int(hire["current_day"]), "hire_id": hire["id"], "items": items}
    doc = await db.cod_calendars.find_one({"user_id": user_id}, {"_id": 0})
    if doc:
        lad = await cal.ladders(user_id, cal.module_ids_of(doc))
        v = cal.day_view(doc, lad, on)
        if v and v.get("day"):
            content = s2.content_for(v["today"])
            return {"stage": 2, "day": s2.day_number(v["day"]), "calendar_day": v["day"],
                    "items": [{"module_id": it["module_id"], "topic": it["topic"], "part": it.get("part"),
                               "ladder": it.get("ladder", 0)} for it in v["today"]],
                    "content": content}
    return None


async def todays_learners(office_id: Optional[str], on: str) -> dict:
    """leader_id → [learner rows] for everyone on a bunny hop on `on`."""
    from database import db
    q = {"date": on, "hops.0": {"$exists": True}}
    if office_id:
        q["office_id"] = office_id
    members: dict[str, Optional[str]] = {}
    async for sec in db.sectors.find(q, {"_id": 0, "hops": 1, "office_id": 1}):
        for hop in sec.get("hops") or []:
            for i in hop.get("member_ids") or []:
                members[str(i)] = sec.get("office_id")
    if not members:
        return {}
    names = {}
    from bson import ObjectId
    oids = [ObjectId(i) for i in members if ObjectId.is_valid(i)]
    async for u in db.users.find({"_id": {"$in": oids}, "deleted": {"$ne": True}}, {"name": 1}):
        names[str(u["_id"])] = u.get("name") or ""
    out: dict[str, list] = {}
    for uid, office in members.items():
        if uid not in names:
            continue
        lr = await learner(uid, on)
        if not lr:
            continue
        row = {"user_id": uid, "name": names[uid], **lr}
        for lead in await hop_leaders(office, uid, [on]):
            out.setdefault(lead, []).append(row)
    return out


def _topics(lr: dict) -> str:
    return " + ".join(it["topic"] for it in lr.get("items") or [])


# ── Pushes ─────────────────────────────────────────────────────────────────

async def _push_round(kind: str, force: bool = False) -> int:
    """One push per hop leader per day per kind ("car" or "home")."""
    from database import db
    from core.push import send_push_to_user
    on = today_iso()
    sent = 0
    by_leader = await todays_learners(None, on)
    for lead, rows in by_leader.items():
        key = {"_id": f"{on}|{kind}|{lead}"}
        if not force and await db.car_cod_pushes.find_one(key):
            continue
        one = rows[0]
        who = _first_name(one["name"])
        if kind == "car":
            title = "🚗 In the car: teach COD"
            body = (f"Teach {who} Day {one['day']}: {_topics(one)}" if len(rows) == 1 else
                    "Teach " + ", ".join(f"{_first_name(r['name'])} (Day {r['day']})" for r in rows[:3]) + " on the drive.")
            url = "/car-cod"
        else:
            title = "🏁 On the drive home"
            body = (f"How did {who}'s COD go today? Grade Day {one['day']}." if len(rows) == 1 else
                    "How did their COD go? Grade " + ", ".join(f"{_first_name(r['name'])} (Day {r['day']})" for r in rows[:3]) + ".")
            url = "/car-cod?home=1"
        try:
            await send_push_to_user(lead, title, body, {"type": f"car_cod_{kind}", "url": url})
            await db.car_cod_pushes.update_one(key, {"$set": {"sent_at": datetime.now(APP_TZ).isoformat(),
                                                              "learners": [r["user_id"] for r in rows]}}, upsert=True)
            sent += 1
        except Exception:
            logger.warning("car_cod: push failed", exc_info=True)
    return sent


async def car_push_tick(force: bool = False) -> int:
    try:
        return await _push_round("car", force)
    except Exception:
        logger.warning("car_cod: car push round failed", exc_info=True)
        return 0


async def drive_home_tick(force: bool = False) -> int:
    try:
        return await _push_round("home", force)
    except Exception:
        logger.warning("car_cod: drive-home push round failed", exc_info=True)
        return 0
