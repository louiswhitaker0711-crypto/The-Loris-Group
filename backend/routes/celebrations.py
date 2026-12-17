"""Celebrations (the Owner, 17 Dec 2026): the big moments the Hub celebrates
on someone's own screen, behind the Owner's "New animations" trial switch.

    GET /api/celebrations/me → where the person stands right now:
        {date, week_ending,
         today: {signups, goal},                 daily goal hit = signups >= goal > 0
         week:  {signups, band, breakeven},      green / super green, breakeven hit
         best:  {day, week},                     their best day / week BEFORE today / this week
         stage: {current, name}}                 their COD stage (advancement)

The server only reports; the phone decides what's new (it remembers what it
has already celebrated), so nothing is stored here and nobody else is told.
Sign-ups come from Bells (Silver + Gold), the same as everywhere else; today's
goal is the one on their sector set-up (or breakdown).
"""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Request

from auth import get_current_user
from core.app_time import APP_TZ
from core.breakeven_alerts import breakeven_for, week_ending, week_total
from core.week_bands import week_band
from database import db

router = APIRouter()


def _day_signups(entry: dict, idx: int) -> int:
    days = entry.get("days") or []
    if idx >= len(days):
        return 0
    d = days[idx] or {}
    return int(d.get("over30") or 0) + int(d.get("under30") or 0)


@router.get("/celebrations/me")
async def my_celebrations(request: Request):
    user = await get_current_user(request)
    uid = str(user["_id"])
    now = datetime.now(APP_TZ)
    today = now.date()
    iso = today.isoformat()
    week = week_ending(today)
    idx = today.weekday()

    entries = [e async for e in db.bells_entries.find(
        {"user_id": uid}, {"_id": 0, "week_ending": 1, "days": 1, "break_even": 1})]
    this_week = next((e for e in entries if e.get("week_ending") == week), None)

    # Best day and best week before now.
    best_day = 0
    best_week = 0
    for e in entries:
        we = e.get("week_ending") or ""
        if we > week:
            continue
        for i in range(7):
            if we == week and i >= idx:
                continue
            best_day = max(best_day, _day_signups(e, i))
        if we < week:
            best_week = max(best_week, week_total(e))

    today_signups = _day_signups(this_week, idx) if this_week else 0
    week_signups = week_total(this_week) if this_week else 0

    sd = await db.sector_days.find_one({"user_id": uid, "date": iso}, {"_id": 0, "setup": 1, "breakdown": 1}) or {}
    goal: Optional[int] = (sd.get("setup") or {}).get("goal") or (sd.get("breakdown") or {}).get("goal")
    # Before Bells is filled in at the end of the day, the breakdown's hit counts.
    hit = (sd.get("breakdown") or {}).get("hit")
    if isinstance(hit, int) and hit > today_signups:
        today_signups = hit

    breakeven = None
    try:
        person = await db.users.find_one({"_id": user["_id"]}) or user
        office_id = person.get("office_id")
        fees = (await db.commission_fees.find_one({"office_id": office_id}, {"_id": 0})
                or await db.commission_fees.find_one({}, {"_id": 0}))
        rate = None
        if person.get("earnings_plan"):
            from core.sign_up_value import rate_for
            rate = (await rate_for(db, person, fees))["per_sign_up"]
        breakeven = breakeven_for(this_week or {}, person.get("earnings_plan"), fees, rate)
    except Exception:
        breakeven = None

    stage = None
    try:
        from routes.people import _cod
        cod = await _cod({**user, "_id": user["_id"]}, uid)
        cur = cod.get("current_stage")
        name = next((s.get("name") for s in cod.get("stages") or [] if s.get("stage") == cur), None)
        if cur is not None:
            stage = {"current": cur, "name": name}
    except Exception:
        stage = None

    return {
        "date": iso,
        "week_ending": week,
        "today": {"signups": today_signups, "goal": goal},
        "week": {"signups": week_signups, "band": week_band(week_signups), "breakeven": breakeven},
        "best": {"day": best_day, "week": best_week},
        "stage": stage,
    }
