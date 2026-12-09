"""The office KPI bulletin (the Owner, 9 Dec 2026).

An Admin on Field KPIs shares where the office is for the chosen days as a
picture for the group chat: the office's average day against the Owner's Law
of Averages, each step's conversion, standouts (each step ratio, and volume:
doors and spoken to), and what's good / what to work on, written by the AI
and edited by the Admin before it's shared.

The code decides every number and every standout; the AI only writes the
words. Everything is judged against what good looks like (the Law of
Averages), never the office average.
"""
from __future__ import annotations

from core.loa_targets import DAILY

# A day's steps, in order: (metric key, label, Law of Averages per day).
STEPS = [
    ("doors_knocked", "Doors", DAILY["doors"]),
    ("spoken_to", "Spoken to", DAILY["spoken"]),
    ("pitches_commenced", "Pitched", DAILY["pitched"]),
    ("pitches_closed", "Closed", DAILY["closed"]),
    ("sales", "Sign-ups", DAILY["sign_ups"]),
]

# Each step's conversion (from → to), and the Law of Averages' own rate.
# `min_per_day` is how much of the "from" step someone needs per day in the
# field before their rate counts (so 2 of 2 can't win).
CONVERSIONS = [
    ("doors_knocked", "spoken_to", "Spoken to from doors", 50),
    ("spoken_to", "pitches_commenced", "Pitched from spoken to", 30),
    ("pitches_commenced", "pitches_closed", "Closed from pitched", 10),
    ("pitches_closed", "sales", "Sign-ups from closed", 6),
]
_LOA = {k: target for k, _, target in STEPS}


def target_rate(a: str, b: str) -> float:
    return _LOA[b] / _LOA[a]


def rag(value: float | None, target: float) -> str | None:
    """Green at or above what good looks like, amber within 15%, else red."""
    if value is None or not target:
        return None
    r = value / target
    return "green" if r >= 1 else "amber" if r >= 0.85 else "red"


def short_names(reps: list[dict]) -> dict[str, str]:
    """First names; a surname initial when two share a first name."""
    full = {r["key"]: (r.get("rep_name") or r.get("badge_number") or "Someone").strip() for r in reps}
    firsts: dict[str, int] = {}
    for n in full.values():
        f = n.split(" ")[0].lower()
        firsts[f] = firsts.get(f, 0) + 1
    out = {}
    for k, n in full.items():
        parts = n.split(" ")
        out[k] = parts[0] if firsts[parts[0].lower()] == 1 or len(parts) < 2 else f"{parts[0]} {parts[-1][0]}"
    return out


def _pct(n: float) -> float:
    return round(n * 100)


def build_facts(summary: dict) -> dict:
    """Everything the poster and the AI need, from GET /owneriq/summary."""
    reps = [r for r in (summary.get("reps") or []) if not r.get("excluded") and not r.get("zero")]
    names = short_names(reps)
    avg = summary.get("avg_per_rep_day") or {}
    totals = summary.get("group_totals") or {}

    office_steps = [{
        "key": k, "label": label, "target": target,
        "per_day": round(avg.get(k) or 0, 1), "total": totals.get(k) or 0,
        "rag": rag(avg.get(k) or 0, target),
    } for k, label, target in STEPS]

    office_rates = []
    for a, b, label, _ in CONVERSIONS:
        rate = (totals.get(b) or 0) / totals[a] if totals.get(a) else None
        t = target_rate(a, b)
        office_rates.append({
            "key": f"{a}>{b}", "label": label, "rate": _pct(rate) if rate is not None else None,
            "target": _pct(t), "rag": rag(_pct(rate), _pct(t)) if rate is not None else None,
        })

    people = []
    for r in reps:
        days = r.get("active_days") or 1
        t = r.get("totals") or {}
        per_day = {k: round((t.get(k) or 0) / days, 1) for k, _, _ in STEPS}
        rates = {}
        for a, b, _, _ in CONVERSIONS:
            rates[f"{a}>{b}"] = _pct((t.get(b) or 0) / t[a]) if t.get(a) else None
        people.append({"key": r["key"], "name": names[r["key"]], "days": days,
                       "totals": {k: t.get(k) or 0 for k, _, _ in STEPS},
                       "per_day": per_day, "rates": rates})

    return {
        "range": summary.get("range") or {},
        "people_count": len(people),
        "office_steps": office_steps,
        "office_rates": office_rates,
        "standouts": standouts(people),
        "people": people,
    }


def standouts(people: list[dict]) -> list[dict]:
    """The best at each step ratio, and the most doors / spoken to per day.

    Ratios need enough of the step behind them per day in the field; ties go
    to whoever did more of it. Nobody gets a standout below the Law of
    Averages' rate for that step, so a standout is always worth copying."""
    out = []
    for key, label in (("doors_knocked", "Most doors"), ("spoken_to", "Most spoken to")):
        have = [p for p in people if p["per_day"][key] > 0]
        if not have:
            continue
        best = max(have, key=lambda p: (p["per_day"][key], p["totals"][key]))
        days = best["days"]
        out.append({"kind": "volume", "title": label, "name": best["name"],
                    "value": f"{best['per_day'][key]:g} a day" if days > 1 else f"{best['totals'][key]}",
                    "detail": f"{best['totals'][key]} over {days} days" if days > 1 else "in the day"})
    for a, b, label, min_per_day in CONVERSIONS:
        rk = f"{a}>{b}"
        have = [p for p in people
                if p["rates"][rk] is not None and p["totals"][a] >= min_per_day * p["days"]
                and p["rates"][rk] >= _pct(target_rate(a, b))]
        if not have:
            continue
        best = max(have, key=lambda p: (p["rates"][rk], p["totals"][a]))
        out.append({"kind": "ratio", "title": label, "name": best["name"],
                    "value": f"{best['rates'][rk]:g}%",
                    "detail": f"{best['totals'][b]} of {best['totals'][a]} (good is {_pct(target_rate(a, b)):g}%)"})
    return out


def fallback_writing(facts: dict) -> dict:
    """Plain wording from the numbers, for when the AI can't be reached."""
    good, work = [], []
    for s in facts["office_steps"] + facts["office_rates"]:
        is_rate = "rate" in s
        val = f"{s['rate']:g}%" if is_rate else f"{s['per_day']:g} a day"
        tgt = f"{s['target']:g}%" if is_rate else f"{s['target']}"
        if s["rag"] == "green":
            good.append(f"{s['label']}: {val}, at or above the {tgt} we aim for.")
        elif s["rag"] in ("amber", "red"):
            work.append(f"{s['label']}: {val} against {tgt}.")
    for st in facts["standouts"]:
        good.append(f"{st['name']} leads {st['title'].lower()} ({st['value']}).")
    return {"headline": "Where we are as an office", "good": good[:4], "work_on": work[:3]}
