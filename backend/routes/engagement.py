"""Getting the useful-but-unused tools used (the Owner, 19 Dec 2026).

- POST /coaching/impacts/{id}/opened: someone opened a Coaching impact, so
  its 3 quick questions can wait for them in Needs you until they pass.
- GET /engagement/me: how often you were seen doing your COD item this week,
  and the quick questions still waiting for you (this week's COD focus, and
  impacts you've opened in the last 14 days but not passed).
- GET /engagement/usage: for Weekly Review (Admins and Coach+): who picked a
  COD item in set-ups, who was seen doing it, who marked it, quick questions
  passed, impacts opened and COD/leadership rungs ticked that week.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Request

from auth import get_current_user, sees_whole_office
from core.app_time import APP_TZ
from database import db

router = APIRouter()

LIVE = {"deleted": {"$ne": True}, "is_active": {"$ne": False}, "is_visitor": {"$ne": True}}
OPENED_DAYS = 14


def _week(week: Optional[str]) -> tuple[str, str]:
    """(monday, sunday) ISO dates of the week holding `week` (default today)."""
    try:
        d = date.fromisoformat(week[:10]) if week else datetime.now(APP_TZ).date()
    except ValueError:
        raise HTTPException(status_code=400, detail="week must be a date (YYYY-MM-DD)")
    sunday = d + timedelta(days=6 - d.weekday())
    return (sunday - timedelta(days=6)).isoformat(), sunday.isoformat()


def _uid(user: dict) -> str:
    return str(user.get("id") or user.get("_id") or "")


@router.post("/coaching/impacts/{impact_id}/opened")
async def impact_opened(impact_id: str, request: Request):
    user = await get_current_user(request)
    imp = await db.coaching_impacts.find_one({"id": impact_id}, {"_id": 0, "id": 1, "title": 1})
    if not imp:
        raise HTTPException(status_code=404, detail="Impact not found")
    now = datetime.now(timezone.utc).isoformat()
    await db.coaching_impact_reads.update_one(
        {"user_id": _uid(user), "impact_id": impact_id},
        {"$set": {"opened_at": now, "title": imp.get("title") or "", "office_id": user.get("office_id")},
         "$setOnInsert": {"first_opened_at": now}},
        upsert=True)
    return {"ok": True}


async def _quiz_passed(uid: str, module_id: str) -> bool:
    row = await db.module_progress.find_one(
        {"module_id": module_id, "$or": [{"target_user_id": uid}, {"user_id": uid, "target_user_id": {"$exists": False}}]},
        {"quiz_passed": 1})
    return bool((row or {}).get("quiz_passed"))


@router.get("/engagement/me")
async def my_engagement(request: Request):
    user = await get_current_user(request)
    uid = _uid(user)
    mon, sun = _week(None)
    seen = [{"date": o.get("date"), "by_name": o.get("by_name") or "", "module_id": o.get("module_id")}
            async for o in db.cod_observations.find(
                {"user_id": uid, "date": {"$gte": mon, "$lte": sun}}, {"_id": 0}).sort("date", -1)]
    quizzes: list[dict] = []
    focus = await db.cod_focus.find_one({"user_id": uid, "week_ending": sun}, {"_id": 0})
    if focus and focus.get("module_id") and not await _quiz_passed(uid, focus["module_id"]):
        quizzes.append({"kind": "focus", "id": focus["module_id"], "title": focus.get("topic") or "your COD focus",
                        "href": f"/module/{focus['module_id']}"})
    since = (datetime.now(timezone.utc) - timedelta(days=OPENED_DAYS)).isoformat()
    passed = {p.get("impact_id") async for p in db.coaching_impact_quiz_passes.find(
        {"user_id": uid, "passed": True}, {"impact_id": 1})}
    async for r in db.coaching_impact_reads.find({"user_id": uid, "opened_at": {"$gte": since}}).sort("opened_at", -1):
        if r.get("impact_id") in passed:
            continue
        quizzes.append({"kind": "impact", "id": r["impact_id"], "title": r.get("title") or "an impact",
                        "href": f"/cod/{r['impact_id']}"})
        if len(quizzes) >= 5:
            break
    return {"week_ending": sun, "cod_seen_week": len(seen), "cod_seen": seen, "quizzes": quizzes}


def _in_week(d: Optional[str], mon: str, sun: str) -> bool:
    return bool(d) and mon <= str(d)[:10] <= sun


@router.get("/engagement/usage")
async def office_usage(request: Request, week: Optional[str] = None):
    user = await get_current_user(request)
    if not sees_whole_office(user):
        raise HTTPException(status_code=403, detail="Admins and Coach+ only")
    office = user.get("office_id")
    mon, sun = _week(week)
    people: dict[str, dict] = {}
    async for u in db.users.find({**LIVE, "office_id": office, "is_demo": {"$ne": True}}, {"name": 1, "role": 1}):
        people[str(u["_id"])] = {"id": str(u["_id"]), "name": u.get("name") or "", "role": u.get("role") or "",
                                 "cod_picked": 0, "cod_seen": 0, "cod_marked": 0, "quizzes": 0,
                                 "impacts_read": 0, "rungs": 0}
    ids = list(people)

    def bump(uid, key, n=1):
        if uid in people:
            people[uid][key] += n

    async for d in db.sector_days.find({"user_id": {"$in": ids}, "date": {"$gte": mon, "$lte": sun},
                                        "setup.cod_module_id": {"$nin": [None, ""]}}, {"user_id": 1}):
        bump(d["user_id"], "cod_picked")
    async for o in db.cod_observations.find({"user_id": {"$in": ids}, "date": {"$gte": mon, "$lte": sun}},
                                            {"user_id": 1, "by_id": 1}):
        bump(o["user_id"], "cod_seen")
        bump(str(o.get("by_id") or ""), "cod_marked")
    async for p in db.module_progress.find(
            {"$or": [{"target_user_id": {"$in": ids}}, {"user_id": {"$in": ids}}]},
            {"target_user_id": 1, "user_id": 1, "quiz_passed_at": 1, "ladder_dates": 1}):
        who = str(p.get("target_user_id") or p.get("user_id") or "")
        if _in_week(p.get("quiz_passed_at"), mon, sun):
            bump(who, "quizzes")
        bump(who, "rungs", sum(1 for v in (p.get("ladder_dates") or {}).values() if _in_week(v, mon, sun)))
    async for p in db.coaching_impact_quiz_passes.find({"user_id": {"$in": ids}, "passed": True},
                                                       {"user_id": 1, "passed_at": 1}):
        if _in_week(p.get("passed_at"), mon, sun):
            bump(p["user_id"], "quizzes")
    async for r in db.coaching_impact_reads.find({"user_id": {"$in": ids}}, {"user_id": 1, "opened_at": 1}):
        if _in_week(r.get("opened_at"), mon, sun):
            bump(r["user_id"], "impacts_read")

    keys = ("cod_picked", "cod_seen", "cod_marked", "quizzes", "impacts_read", "rungs")
    rows = [p for p in people.values() if any(p[k] for k in keys)]
    rows.sort(key=lambda p: (-sum(p[k] for k in keys), p["name"]))
    totals = {k: sum(p[k] for p in people.values()) for k in keys}
    return {"week_ending": sun, "totals": totals, "people": rows,
            "nobody": sorted(p["name"] for p in people.values() if not any(p[k] for k in keys))}
