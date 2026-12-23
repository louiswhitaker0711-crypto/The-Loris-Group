"""The new Home's sunrise hero (the Owner, 23 Dec 2026; a trial on the Owner's
phone first).

GET /home/hero: what the sunrise hero and its white sheet show.
- week: your sign-ups this week (Bells) against your weekly goal; the sun
  climbs towards the goal.
- numbers: your doors / pitched / closed this week, from your breakdowns
  (OwnerIQ is off, so there are no live numbers during the day).
- office: the office's sign-ups this week against 200 LW, split by its
  first-gen teams (a team whose leader reports to an Admin, or to nobody),
  in each team's own colour; everyone else counts under the office's name.
  Visitors never count.
- win: the best day so far this week (most sign-ups on one day, then most
  Gold, then the latest day), e.g. "Example: 5 sign-ups yesterday · all Gold".
"""
from __future__ import annotations

from datetime import datetime, timedelta

from fastapi import APIRouter, Request

from auth import get_current_user
from core.app_time import APP_TZ
from core.brand import ORG_NAME
from core.loa_targets import DAILY
from core.weekly_review import WALL_GOAL, _sales
from database import db

router = APIRouter()

PALETTE = ["#22d0ec", "#e879a0", "#f5c542", "#7c5cd6", "#2aa876", "#e46a3a"]
DEFAULT_GOAL = 15  # Green on the weekly traffic light


def _week_ending(now: datetime) -> str:
    d = now.date()
    return (d + timedelta(days=6 - d.weekday())).isoformat()


def _week_sales(entry: dict) -> int:
    return sum(_sales(d) for d in (entry.get("days") or []) if (d or {}).get("status", "off") in ("in", "off"))


def first_gen_teams(people: list[dict]) -> tuple[dict[str, str], list[dict]]:
    """(person id -> team leader id, [team leaders]) for the office's first-gen
    teams. Anyone not under one maps to ''."""
    by_id = {str(p["_id"]): p for p in people}
    admins = {i for i, p in by_id.items() if (p.get("role") or "") == "admin"}
    kids: dict[str, list[str]] = {}
    for i, p in by_id.items():
        boss = str(p.get("reports_to") or "")
        if boss and boss in by_id:
            kids.setdefault(boss, []).append(i)
    leaders = [p for i, p in by_id.items() if i not in admins and kids.get(i)
               and (not p.get("reports_to") or str(p.get("reports_to")) in admins or str(p.get("reports_to")) not in by_id)]
    team_of: dict[str, str] = {i: "" for i in by_id}
    for lead in leaders:
        stack = [str(lead["_id"])]
        while stack:
            x = stack.pop()
            if team_of.get(x):
                continue
            team_of[x] = str(lead["_id"])
            stack.extend(kids.get(x, []))
    return team_of, leaders


@router.get("/home/hero")
async def home_hero(request: Request):
    user = await get_current_user(request)
    uid = str(user["id"])
    office = user.get("office_id")
    now = datetime.now(APP_TZ)
    we = _week_ending(now)
    mon = (now.date() - timedelta(days=now.weekday())).isoformat()

    mine = await db.bells_entries.find_one({"user_id": uid, "week_ending": we}, {"_id": 0}) or {}
    goal = mine.get("weekly_goal") or DEFAULT_GOAL

    nums = {"doors": 0, "spoken": 0, "pitched": 0, "closed": 0}
    field_days = 0
    async for d in db.sector_days.find({"user_id": uid, "date": {"$gte": mon, "$lte": now.date().isoformat()}}, {"breakdown": 1}):
        b = d.get("breakdown") or {}
        if int(b.get("doors") or 0) > 0:
            field_days += 1
        for k in nums:
            nums[k] += int(b.get(k) or 0)
    # Your average day this week (breakdown days only), next to the Law of
    # Averages, so the numbers under the sunrise read as "a day".
    per_day = {k: (round(v / field_days) if field_days else 0) for k, v in nums.items()}
    per_day["sign_ups"] = round(_week_sales(mine) / field_days, 1) if field_days else 0

    people = await db.users.find(
        {"office_id": office, "deleted": {"$ne": True}, "is_visitor": {"$ne": True}, "is_demo": {"$ne": True}},
        {"name": 1, "role": 1, "reports_to": 1, "team_name": 1, "team_colors": 1, "team_colors_auto": 1}).to_list(5000)
    team_of, leaders = first_gen_teams(people)
    totals: dict[str, int] = {}
    office_sales = 0
    names = {str(p["_id"]): (p.get("name") or "").split(" ")[0] for p in people}
    today_i = now.weekday()
    best: tuple = ()  # (day index, sales, gold, round, name)
    async for e in db.bells_entries.find({"office_id": office, "week_ending": we}, {"user_id": 1, "days": 1}):
        who = str(e.get("user_id") or "")
        if who not in team_of:
            continue  # visitors and anyone not in the office
        for i, day in enumerate((e.get("days") or [])[:today_i + 1]):
            n = _sales(day)
            if n:
                cand = (i, n, int((day or {}).get("over30") or 0), int((day or {}).get("memberships") or 0), names.get(who, ""))
                if not best or (cand[1], cand[2], cand[0]) > (best[1], best[2], best[0]):
                    best = cand
        s = _week_sales(e)
        office_sales += s
        totals[team_of[who]] = totals.get(team_of[who], 0) + s
    teams = []
    for i, lead in enumerate(sorted(leaders, key=lambda p: -totals.get(str(p["_id"]), 0))):
        colour = ((lead.get("team_colors") or {}).get("primary") or (lead.get("team_colors_auto") or {}).get("primary")
                  or PALETTE[i % len(PALETTE)])
        name = lead.get("team_name") or f"{(lead.get('name') or '').split(' ')[0]}'s team"
        teams.append({"id": str(lead["_id"]), "name": name, "colour": colour, "sales": totals.get(str(lead["_id"]), 0)})
    rest = totals.get("", 0)
    if rest:
        teams.insert(0, {"id": "", "name": ORG_NAME, "colour": "#0c2340", "sales": rest})

    win = None
    if best:
        i, n, gold, rnd, name = best
        when = "today" if i == today_i else "yesterday" if i == today_i - 1 else \
            ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][i]
        extra = " · all Gold" if gold == n else f" · {gold} Gold" if gold else ""
        win = {"name": name, "text": f"{n} sign-up{'s' if n != 1 else ''} {'on ' if when not in ('today', 'yesterday') else ''}{when}{extra}",
               "round": rnd}

    return {"win": win, "first_name": (user.get("name") or "").split(" ")[0], "week_ending": we,
            "week": {"sign_ups": _week_sales(mine), "goal": int(goal)},
            "numbers": nums, "field_days": field_days, "per_day": per_day,
            "aims": {k: DAILY[k] for k in ("sign_ups", "doors", "spoken", "pitched", "closed")},
            "office": {"sales": office_sales, "goal": WALL_GOAL, "teams": teams}}
