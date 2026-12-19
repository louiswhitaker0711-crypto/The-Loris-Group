"""Coaching today — the new start you're with, at the top of a Coach's Home.

The Owner's call (22 Oct 2026): when a Coach is coaching a new start in the
field, Home leads with that person's day plan and what the Coach needs to do
with them, all day.

Who: any new start (an active hire on Days 1-8) in the caller's bunny hop
today; if the caller isn't in a hop (or hops aren't set), anyone in the
caller's sector today. On BA Academy days (Days 1-2, in the office) an
Admin gets every new start on those days: the Owner runs the Academy.

    GET /api/coaching/today
      → {"date", "people": [{hire_id, name, day_number, day_label,
           objective, assessment_id, done, day_over, can_grade, trainee_user_id,
           breakeven_due (Day 4 on), breakeven (null until worked out),
           behind: [{topic, grade, expected, day}],
           checklist items also carry status (new|keep), changed_from, ahead,
           checklist: [{id, topic, category, confidence_expected, taught,
                        what_good_looks_like, expected_outcome}]}]}
    PUT /api/coaching/today/taught   {item_id, taught}
      Tick "taught" on one of today's checklist rows, for someone in your hop
      or sector today (or anyone you can already grade). Grading itself stays
      on the assessment screen, with the new start's own Coach.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Request

from auth import get_current_user, can_access_hire
from core.app_time import APP_TZ
from core.grading_time import latest_field_start, academy_day_over
from core.coaching_guide import classify, flags
from database import db

router = APIRouter()

FIRST_DAYS = 8
ACADEMY_DAYS = 2
BREAKEVEN_DAY = 4     # field day 2 (Thursday): work out their breakeven


async def _breakeven(user_id, office_id) -> Optional[int]:
    from bson import ObjectId
    from core.earnings_plan import compute
    try:
        u = await db.users.find_one({"_id": ObjectId(str(user_id))}, {"earnings_plan": 1})
    except Exception:
        u = None
    plan = (u or {}).get("earnings_plan")
    if not plan:
        return None
    fees = (await db.commission_fees.find_one({"office_id": office_id}, {"_id": 0})
            or await db.commission_fees.find_one({}, {"_id": 0}))
    from core.sign_up_value import per_sign_up_for
    return compute(plan, fees, await per_sign_up_for(db, user_id, fees)).get("breakeven")


def _today() -> str:
    return datetime.now(APP_TZ).date().isoformat()


def graded_before_today(when, now: Optional[datetime] = None) -> bool:
    """True when a day was graded before the latest field start (13:30, or
    10:00 on a Saturday): it belongs to an earlier day, not today."""
    try:
        dt = datetime.fromisoformat(str(when))
    except (TypeError, ValueError):
        return False
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=APP_TZ)
    return dt < latest_field_start(now)


def day_label(day: int) -> str:
    """Days 1-2 are the BA Academy; 3-8 are field days 1-6."""
    return f"BA Academy Day {day}" if day <= 2 else f"Field day {day - 2}"


def people_with(sec: Optional[dict], me: str) -> list[str]:
    """Who the caller is working with today: their bunny hop, else the sector."""
    if not sec:
        return []
    for h in sec.get("hops") or []:
        ids = [str(i) for i in (h.get("member_ids") or [])]
        if me in ids:
            return [i for i in ids if i != me]
    everyone = [str(i) for i in (sec.get("member_ids") or [])] + [str(sec.get("leader_id") or "")]
    return [i for i in dict.fromkeys(everyone) if i and i != me]


def hop_mates(sec: Optional[dict], me: str) -> list[str]:
    """The others on the caller's own bunny hop today (not if they're its shadow)."""
    for h in (sec or {}).get("hops") or []:
        ids = [str(i) for i in (h.get("member_ids") or [])]
        if me in ids and me not in [str(i) for i in (h.get("shadow_ids") or [])]:
            return [i for i in ids if i != me]
    return []


async def _my_sector(user: dict, iso: str) -> Optional[dict]:
    from routes.coverage import sector_of
    return await sector_of(str(user["id"]), iso, user.get("office_id"))


async def _objective(day: int) -> str:
    doc = await db.targets.find_one({"day_number": day}, {"_id": 0, "day_objective": 1})
    if doc and doc.get("day_objective"):
        return doc["day_objective"]
    from seed_data import DAY_TARGETS
    t = next((t for t in DAY_TARGETS if t.get("day_number") == day), None)
    return (t or {}).get("day_objective") or ""


async def _manual_notes(office_id: Optional[str], day: int) -> dict[str, dict]:
    manuals = await db.training_manual.find({"day_number": day, "office_id": office_id}).to_list(200)
    if not manuals:
        manuals = await db.training_manual.find({"day_number": day, "office_id": None}).to_list(200)
    return {f"D{day}-{m.get('sequence', 0):02d}": m for m in manuals}


async def _past_grades(hire_id: str, day: int) -> list[dict]:
    """Every graded topic from a new start's earlier days: {topic, grade, expected, day}."""
    out: list[dict] = []
    async for a in db.daily_assessments.find(
            {"new_hire_id": hire_id, "day_number": {"$lt": day}, "completed": True}, {"_id": 0, "id": 1, "day_number": 1}):
        async for it in db.delivery_checklist.find({"assessment_id": a["id"]},
                                                   {"_id": 0, "topic": 1, "grade": 1, "confidence_expected": 1}):
            if it.get("grade"):
                out.append({"topic": it.get("topic"), "grade": it.get("grade"),
                            "expected": it.get("confidence_expected"), "day": a.get("day_number")})
    return out


@router.get("/coaching/today")
async def coaching_today(request: Request):
    user = await get_current_user(request)
    out = await _new_starts_today(user)
    try:
        out["cod2"] = await cod2_today(user, out["date"])
    except Exception:
        import logging
        logging.getLogger(__name__).warning("coaching today: COD 2 failed", exc_info=True)
        out["cod2"] = {"mode": None, "people": []}
    return out


async def cod2_today(user: dict, iso: str, now: Optional[datetime] = None) -> dict:
    """Today's COD 2 for the Stage 2s a Coach looks after (the Owner, 23 Nov
    2026): in the morning, everyone on their team (to plan Primetime and the
    set-ups); once the field has started, only the people on their own bunny
    hop (what to look for on the doors). Each with today's items and anything
    earlier still not at Know."""
    from core.cod_calendar import day_views
    from auth import get_subtree_ids
    from bson import ObjectId
    role = (user.get("role") or "").lower()
    me = str(user["id"])
    now = (now or datetime.now(APP_TZ)).astimezone(APP_TZ)
    in_field = now.weekday() != 6 and latest_field_start(now).date() == now.date()
    if in_field:
        mode = "hop"
        ids = hop_mates(await _my_sector(user, iso), me)
    elif role in ("leader", "admin"):
        mode = "team"
        ids = [i for i in await get_subtree_ids(me) if i != me]
    else:
        return {"mode": None, "people": []}
    views = await day_views(ids, iso)
    if not views:
        return {"mode": mode, "people": []}
    names = {str(u["_id"]): u.get("name") or "" async for u in db.users.find(
        {"_id": {"$in": [ObjectId(i) for i in views if ObjectId.is_valid(i)]},
         "deleted": {"$ne": True}, "is_active": {"$ne": False}}, {"name": 1})}
    people = [{"user_id": uid, "name": names[uid], **v} for uid, v in views.items() if uid in names]
    people.sort(key=lambda p: (-len(p["behind"]), p["name"].lower()))
    return {"mode": mode, "people": people}


async def _new_starts_today(user: dict) -> dict:
    iso = _today()
    role = (user.get("role") or "").lower()
    if role not in ("leader", "admin", "trainee"):
        return {"date": iso, "people": []}
    sec = await _my_sector(user, iso)
    if role == "trainee":
        # A BA leading a new start's bunny hop (the Owner's call, 26 Oct 2026):
        # only the people on their own hop, and only if they aren't a new start.
        ids = hop_mates(sec, str(user["id"]))
        if not ids:
            return {"date": iso, "people": []}
    else:
        ids = people_with(sec, str(user["id"]))
    proj = {"_id": 0, "id": 1, "name": 1, "current_day": 1, "office_id": 1, "trainee_user_id": 1, "start_date": 1}
    hires = await db.new_hires.find(
        {"active": True, "office_id": user.get("office_id"), "trainee_user_id": {"$in": ids}}, proj,
    ).to_list(50) if ids else []
    # The BA Academy (Days 1-2) is in the office, run by the Owner: an Admin
    # gets everyone on an Academy day to tick off, sector or not.
    if (user.get("role") or "").lower() == "admin":
        seen = {h["id"] for h in hires}
        hires += [h for h in await db.new_hires.find(
            {"active": True, "office_id": user.get("office_id"), "current_day": {"$lte": ACADEMY_DAYS}}, proj,
        ).to_list(50) if h["id"] not in seen]
    if not hires:
        return {"date": iso, "people": []}
    out = []
    for h in hires:
        day = int(h.get("current_day") or 1)
        if day > FIRST_DAYS:
            continue
        if role == "trainee" and not await can_access_hire(user, h["id"]):
            continue
        a = await db.daily_assessments.find_one(
            {"new_hire_id": h["id"], "day_number": day},
            {"_id": 0, "id": 1, "completed": 1, "assessment_date": 1, "field_checkin": 1})
        # Graded before today's field started: that day is over (e.g. their
        # Day 8 was signed off yesterday), so it isn't today's coaching.
        if a and a.get("completed") and graded_before_today(a.get("assessment_date")):
            continue
        items = []
        if a:
            notes = await _manual_notes(h.get("office_id"), day)
            for it in await db.delivery_checklist.find({"assessment_id": a["id"]}, {"_id": 0}).to_list(100):
                m = notes.get(it.get("manual_item_id")) or {}
                items.append({
                    "order": str(it.get("manual_item_id") or ""),
                    "id": it.get("id"), "topic": it.get("topic") or "", "category": it.get("category") or "",
                    "confidence_expected": it.get("confidence_expected") or "",
                    "taught": bool(it.get("taught")),
                    "what_good_looks_like": m.get("what_good_looks_like") or None,
                    "expected_outcome": m.get("expected_outcome") or None,
                })
            items.sort(key=lambda x: x.pop("order"))
        # Today's guide: new vs carried over from yesterday's Manual page, and
        # Behind / Ahead from earlier grades (core/coaching_guide.py).
        behind: list = []
        if items:
            yesterday = list((await _manual_notes(h.get("office_id"), day - 1)).values()) if day > 1 else []
            items = classify(items, yesterday)
            items, behind = flags(items, await _past_grades(h["id"], day))
        # Field day 2 (Day 4) onwards: their breakeven, worked out with them.
        be_due = day >= BREAKEVEN_DAY and bool(h.get("trainee_user_id"))
        be = await _breakeven(h.get("trainee_user_id"), h.get("office_id")) if be_due else None
        out.append({
            "hire_id": h["id"], "name": h.get("name") or "",
            "trainee_user_id": h.get("trainee_user_id"), "breakeven_due": be_due, "breakeven": be,
            "day_number": day, "day_label": day_label(day),
            "objective": await _objective(day),
            "assessment_id": (a or {}).get("id"),
            "done": bool((a or {}).get("completed")),
            # An Academy day that ran on an earlier date and wasn't graded:
            # grade it now, no waiting for 17:30 (the Owner, 11 Nov 2026).
            "day_over": academy_day_over(day, h.get("start_date")),
            "can_grade": await can_access_hire(user, h["id"]),
            "checklist": items,
            "behind": behind,
            # The sector-break check-in (the Owner, 19 Dec 2026): how they're doing, the last stretch's focus.
            "checkin": (a or {}).get("field_checkin"),
        })
    out.sort(key=lambda p: (p["day_number"], p["name"].lower()))
    return {"date": iso, "people": out}


@router.put("/coaching/today/taught")
async def tick_taught(request: Request):
    user = await get_current_user(request)
    if (user.get("role") or "").lower() not in ("leader", "admin", "trainee"):
        raise HTTPException(status_code=403, detail="For Coaches")
    body = await request.json()
    item = await db.delivery_checklist.find_one({"id": str(body.get("item_id") or "")}, {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Checklist item not found")
    a = await db.daily_assessments.find_one({"id": item.get("assessment_id")}, {"_id": 0})
    hire = await db.new_hires.find_one({"id": (a or {}).get("new_hire_id")}, {"_id": 0}) if a else None
    if not a or not hire or hire.get("office_id") != user.get("office_id"):
        raise HTTPException(status_code=404, detail="Checklist item not found")
    ok = await can_access_hire(user, hire["id"])
    if not ok:
        # Someone you're with in the field today, on their day today.
        with_me = people_with(await _my_sector(user, _today()), str(user["id"]))
        ok = hire.get("trainee_user_id") in with_me and int(a.get("day_number") or 0) == int(hire.get("current_day") or 0)
    if not ok:
        raise HTTPException(status_code=403, detail="Only for someone you're coaching today")
    taught = bool(body.get("taught"))
    await db.delivery_checklist.update_one({"id": item["id"]}, {"$set": {"taught": taught}})
    from scoring import calculate_checklist_grade
    gs = await calculate_checklist_grade(item["assessment_id"])
    await db.daily_assessments.update_one({"id": item["assessment_id"]}, {"$set": {"checklist_grade_score": gs}})
    return {"id": item["id"], "taught": taught}


CHECKIN_HOW = ("struggling", "getting_there", "nailing_it")


@router.put("/coaching/today/checkin")
async def field_checkin(request: Request):
    """At sector break, two taps on the hop: how the new start is doing on the
    topic they're on, and what the last stretch focuses on (the Owner,
    19 Dec 2026). Kept on the day's assessment, shown when the day is graded."""
    user = await get_current_user(request)
    if (user.get("role") or "").lower() not in ("leader", "admin", "trainee"):
        raise HTTPException(status_code=403, detail="For Coaches")
    body = await request.json()
    how = str(body.get("how") or "")
    if how not in CHECKIN_HOW:
        raise HTTPException(status_code=400, detail="Pick how they're doing")
    focus = str(body.get("focus") or "").strip()[:80]
    hire = await db.new_hires.find_one({"id": str(body.get("hire_id") or "")}, {"_id": 0})
    if not hire or hire.get("office_id") != user.get("office_id"):
        raise HTTPException(status_code=404, detail="Not found")
    ok = await can_access_hire(user, hire["id"])
    if not ok:
        ok = hire.get("trainee_user_id") in people_with(await _my_sector(user, _today()), str(user["id"]))
    if not ok:
        raise HTTPException(status_code=403, detail="Only for someone you're coaching today")
    day = int(hire.get("current_day") or 1)
    a = await db.daily_assessments.find_one({"new_hire_id": hire["id"], "day_number": day}, {"_id": 0, "id": 1})
    if not a:
        raise HTTPException(status_code=404, detail="Their day isn't set up yet")
    doc = {"how": how, "focus": focus, "by_id": str(user["id"]), "by_name": user.get("name") or "",
           "at": datetime.now(timezone.utc).isoformat()}
    await db.daily_assessments.update_one({"id": a["id"]}, {"$set": {"field_checkin": doc}})
    return doc
