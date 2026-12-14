"""The weekly review message on Bells (the Owner, 14 Dec 2026).

A "Weekly review" button on Bells writes a WhatsApp message for the week:
on a Saturday the week ending that day, on Sunday the week just finished,
on Monday last week, and on any other day this week so far. It covers the
office total and trend (against last week, the office piece average, the
200LW goal), positives and standouts (people named only for positives) and
quality (Gold % and The Round %). Positives only, a "we" vibe, the same as
the daily breakdown.

The code works out every number and picks who's mentioned; the AI only
writes the words.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta

from core.kpi_bulletin import office_piece_rag
from core.week_bands import GREEN_WEEK_SALES, SUPER_GREEN_WEEK_SALES, week_band

WALL_GOAL = 200          # 200LW: 200 sign-ups a week
GOLD_GOOD = 90           # Gold % standard
ROUND_GOOD = 75          # The Round % standard
QUALITY_MIN = 5          # sign-ups before someone's Gold / Round % is worth a mention


def review_span(now: datetime) -> dict:
    """Which week to review and up to which day (0 = Monday … 5 = Saturday).

    Sat → the week ending today; Sun → the week just finished; Mon → last
    week; Tue–Fri → this week so far (today counted from 20:00, when Bells
    is filled in; before that, up to yesterday)."""
    d = now.date()
    wd = d.weekday()
    if wd == 5:
        return {"week_ending": (d + timedelta(days=1)).isoformat(), "upto": 5, "complete": True}
    if wd == 6:
        return {"week_ending": d.isoformat(), "upto": 5, "complete": True}
    if wd == 0:
        return {"week_ending": (d - timedelta(days=1)).isoformat(), "upto": 5, "complete": True}
    upto = wd if now.hour >= 20 else wd - 1
    return {"week_ending": (d + timedelta(days=6 - wd)).isoformat(), "upto": upto, "complete": False}


def _sales(day: dict | None) -> int:
    return int((day or {}).get("over30") or 0) + int((day or {}).get("under30") or 0)


def tally(entry: dict, upto: int) -> dict:
    """One person's week up to a day: sign-ups, Gold, The Round, days in."""
    out = {"sales": 0, "gold": 0, "round": 0, "days_in": 0}
    for d in (entry.get("days") or [])[:upto + 1]:
        d = d or {}
        if (d.get("status") or "off") not in ("in", "off"):
            continue
        s = _sales(d)
        out["sales"] += s
        out["gold"] += int(d.get("over30") or 0)
        out["round"] += int(d.get("memberships") or 0)
        if d.get("status") == "in" or s:
            out["days_in"] += 1
    return out


def _pct(a: int, b: int) -> int | None:
    return round(100 * a / b) if b else None


def build_review(*, now_entries: list[dict], last_entries: list[dict], upto: int, complete: bool,
                 names: dict[str, str], best_week_before: dict[str, int], ever_gold_before: set[str],
                 office_goal: int | None = None) -> dict:
    """Everything the message needs. `names` maps user_id → the name to use."""
    last_by = {str(e.get("user_id")): tally(e, upto) for e in last_entries}
    people = []
    for e in now_entries:
        uid = str(e.get("user_id"))
        t = tally(e, upto)
        lw = last_by.get(uid)
        goal = int(e.get("weekly_goal") or 0) or None
        be = int(e.get("break_even") or 0) or None
        people.append({"user_id": uid, "name": names.get(uid) or (e.get("user_name") or "").split(" ")[0],
                       **t, "last_week": lw["sales"] if lw else None, "goal": goal, "break_even": be,
                       "band": week_band(t["sales"]),
                       # A PB only counts against weeks they've had before.
                       "best_week": best_week_before.get(uid),
                       "first_gold": t["gold"] > 0 and uid not in ever_gold_before})

    tot = {k: sum(p[k] for p in people) for k in ("sales", "gold", "round", "days_in")}
    last_tot = sum(v["sales"] for v in last_by.values())
    last_days = sum(v["days_in"] for v in last_by.values())
    pa = round(tot["sales"] / tot["days_in"], 1) if tot["days_in"] else None
    last_pa = round(last_tot / last_days, 1) if last_days else None

    office = {
        "sign_ups": tot["sales"], "last_week": last_tot, "change": tot["sales"] - last_tot,
        "piece_average": pa, "piece_average_band": office_piece_rag(pa) if pa is not None else None,
        "piece_average_last_week": last_pa,
        "wall_goal": WALL_GOAL, "to_wall_goal": max(0, WALL_GOAL - tot["sales"]),
        "office_goal": office_goal or None,
        "gold_pct": _pct(tot["gold"], tot["sales"]), "gold_good": GOLD_GOOD,
        "round_pct": _pct(tot["round"], tot["sales"]), "round_good": ROUND_GOOD,
        "people_in": sum(1 for p in people if p["days_in"]),
        "in_green": sum(1 for p in people if p["sales"] >= GREEN_WEEK_SALES),
    }
    return {"complete": complete, "upto": upto, "office": office, "positives": positives(people, complete)}


def positives(people: list[dict], complete: bool) -> list[dict]:
    """Who's worth a shout-out, and why. Never a zero; never a work-on."""
    out: list[dict] = []
    ranked = sorted((p for p in people if p["sales"] > 0), key=lambda p: -p["sales"])
    for i, p in enumerate(ranked[:5]):
        out.append({"name": p["name"], "why": f"top {i + 1}", "sign_ups": p["sales"]})
    for p in people:
        if p["sales"] <= 0:
            continue
        reasons = []
        if p["sales"] >= SUPER_GREEN_WEEK_SALES:
            reasons.append("Super Green week")
        elif p["sales"] >= GREEN_WEEK_SALES:
            reasons.append("Green week")
        if p.get("best_week") is not None and p["sales"] > p["best_week"]:
            reasons.append(f"best week ever (was {p['best_week']})")
        if p["last_week"] is not None and p["sales"] - p["last_week"] >= 4:
            reasons.append(f"up {p['sales'] - p['last_week']} on last week")
        if p["goal"] and p["sales"] >= p["goal"]:
            reasons.append(f"hit their weekly goal of {p['goal']}")
        if p["break_even"] and p["sales"] >= p["break_even"]:
            reasons.append("hit breakeven")
        if p.get("first_gold"):
            reasons.append("first ever Gold")
        if p["sales"] >= QUALITY_MIN and p["gold"] == p["sales"]:
            reasons.append("100% Gold")
        if p["sales"] >= QUALITY_MIN and _pct(p["round"], p["sales"]) and _pct(p["round"], p["sales"]) >= ROUND_GOOD:
            reasons.append(f"{_pct(p['round'], p['sales'])}% took The Round")
        if reasons:
            out.append({"name": p["name"], "why": "; ".join(reasons), "sign_ups": p["sales"]})
    return out


def week_label(week_ending: str, upto: int, complete: bool) -> str:
    we = date.fromisoformat(week_ending)
    mon = we - timedelta(days=6)
    last = mon + timedelta(days=upto)
    fmt = lambda x: f"{x.day} {x.strftime('%b')}"  # noqa: E731
    if complete:
        return f"week ending {fmt(we - timedelta(days=1))}"
    return f"week so far ({fmt(mon)} to {fmt(last)})"
