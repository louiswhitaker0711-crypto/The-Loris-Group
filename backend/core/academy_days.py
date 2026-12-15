"""A new start's first days read In office on Bells (the Owner, 15 Dec 2026).

The BA Academy (Days 1 and 2, in the office) and the Wednesday shadow day
aren't field days, so on Bells they read In office (yellow, `pc`), like the
Roll Call sheet: the day they started and the next two days, skipping Sunday.
Only a day that's still blank or plain In, with no sign-ups on it, changes;
anything set by hand (No show, Not scheduled) or with sign-ups is left alone.
As In office is an excused day, these never count as zeroes for the
"Retrain needed" alert or against reliability.
"""
from __future__ import annotations

from datetime import date, timedelta

IN_OFFICE = "pc"
DAYS = 3        # Academy Day 1, Day 2, then the shadow day


def academy_dates(start: date) -> list[date]:
    out, d = [], start
    while len(out) < DAYS:
        if d.weekday() != 6:
            out.append(d)
        d += timedelta(days=1)
    return out


def should_mark(day: dict | None) -> bool:
    day = day or {}
    if any(day.get(k) for k in ("over30", "under30", "memberships")):
        return False
    return (day.get("status") or "off") in ("off", "in", "normal", "")


async def mark_academy_days(database, today: date) -> int:
    """Mark every recent new start's Academy days In office. Returns cells changed."""
    from bson import ObjectId
    from owneriq_performance import _bells_entry
    since = (today - timedelta(days=4)).isoformat()
    n = 0
    async for h in database.new_hires.find({"start_date": {"$gte": since, "$lte": today.isoformat()},
                                            "trainee_user_id": {"$nin": [None, ""]}},
                                           {"_id": 0, "start_date": 1, "trainee_user_id": 1, "marked_in_office": 1}):
        uid = str(h["trainee_user_id"])
        if not ObjectId.is_valid(uid):
            continue
        u = await database.users.find_one({"_id": ObjectId(uid), "is_active": {"$ne": False}},
                                          {"office_id": 1, "name": 1, "role": 1, "is_visitor": 1, "is_demo": 1})
        if not u:
            continue
        done = set(h.get("marked_in_office") or [])
        for d in academy_dates(date.fromisoformat(str(h["start_date"])[:10])):
            if d > today or d.isoformat() in done:
                continue
            week_ending = (d + timedelta(days=6 - d.weekday())).isoformat()
            entry = await _bells_entry(u, week_ending)
            if not entry:
                continue
            days = list(entry.get("days") or [])
            while len(days) < 7:
                days.append({"over30": None, "under30": None, "memberships": None, "status": "off"})
            if should_mark(days[d.weekday()]):
                days[d.weekday()] = {**(days[d.weekday()] or {}), "status": IN_OFFICE}
                await database.bells_entries.update_one(
                    {"office_id": entry.get("office_id"), "week_ending": week_ending, "user_id": uid},
                    {"$set": {"days": days}})
                n += 1
            # Once a day's been looked at it's theirs: a change by hand later sticks.
            await database.new_hires.update_one({"trainee_user_id": h["trainee_user_id"], "start_date": h["start_date"]},
                                                {"$addToSet": {"marked_in_office": d.isoformat()}})
    return n
