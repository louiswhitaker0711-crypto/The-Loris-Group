"""The office KPI bulletin (core/kpi_bulletin.py, routes/kpi_bulletin.py)."""
from core.kpi_bulletin import build_facts, fallback_writing, rag, short_names
from routes.kpi_bulletin import office_only, parse_writing

KEYS = ["doors_knocked", "spoken_to", "pitches_commenced", "pitches_closed", "sales"]


def _rep(key, name, days, *nums, **kw):
    return {"key": key, "rep_name": name, "active_days": days, "totals": dict(zip(KEYS, nums)), **kw}


def _summary(reps):
    live = [r for r in reps if not r.get("excluded")]
    tot = {k: sum(r["totals"][k] for r in live) for k in KEYS}
    days = sum(r["active_days"] for r in live)
    return {"range": {"from": "2026-12-07", "to": "2026-12-09"}, "reps": reps,
            "group_totals": tot, "avg_per_rep_day": {k: tot[k] / days for k in KEYS}}


def test_rag_against_law_of_averages():
    assert rag(120, 120) == "green"
    assert rag(105, 120) == "amber"
    assert rag(90, 120) == "red"
    assert rag(None, 120) is None


def test_short_names_first_name_unless_shared():
    names = short_names([{"key": "a", "rep_name": "Alex One"}, {"key": "b", "rep_name": "Alex Two"},
                         {"key": "c", "rep_name": "Jo Three"}])
    assert names == {"a": "Alex O", "b": "Alex T", "c": "Jo"}


def test_facts_and_standouts():
    f = build_facts(_summary([
        _rep("A", "Alex Example", 2, 260, 160, 60, 40, 12),
        _rep("B", "Sam Example", 2, 200, 100, 30, 15, 3),
        _rep("C", "Hidden Example", 1, 500, 400, 200, 100, 50, excluded=True),
    ]))
    assert f["people_count"] == 2                    # the eye toggle leaves Hidden out
    steps = {s["key"]: s for s in f["office_steps"]}
    assert steps["doors_knocked"]["per_day"] == 115.0
    titles = {s["title"]: s["name"] for s in f["standouts"]}
    assert titles["Most doors"] == "Alex"
    assert titles["Sign-ups from closed"] == "Alex"   # 30%, at or above good
    assert "Hidden" not in str(f["standouts"])


def test_ratio_standout_needs_enough_volume():
    # 2 of 2 closed doesn't make a standout.
    f = build_facts(_summary([_rep("A", "Tiny Example", 1, 12, 10, 4, 2, 2)]))
    assert not any(s["kind"] == "ratio" and s["title"] == "Sign-ups from closed" for s in f["standouts"])


def test_parse_writing_and_fallback():
    w = parse_writing('```json\n{"headline": "Big day — well done", "good": ["Alex – top"], "work_on": []}\n```')
    assert "—" not in w["headline"] and w["good"] == ["Alex, top"]
    f = build_facts(_summary([_rep("A", "Alex Example", 1, 130, 80, 30, 20, 6)]))
    fb = fallback_writing(f)
    assert fb["headline"] and fb["good"]


def test_work_ons_never_name_people():
    lines = ["Pitched from spoken to is the gap, as a team.", "Kai and Sam, lift your pitched number."]
    assert office_only(lines, ["Kai", "Sam", "Alex"]) == ["Pitched from spoken to is the gap, as a team."]


def test_office_piece_average_bands():
    from core.kpi_bulletin import office_piece_rag
    assert office_piece_rag(3.0) == "green"     # an office on 3 is doing well
    assert office_piece_rag(2.4) == "amber"
    assert office_piece_rag(1.9) == "red"


def test_previous_range():
    from core.kpi_bulletin import previous_range
    assert previous_range("2026-12-08", "2026-12-08") == ("2026-12-07", "2026-12-07")
    assert previous_range("2026-12-07", "2026-12-07") == ("2026-12-05", "2026-12-05")   # Monday → Saturday
    assert previous_range("2026-11-30", "2026-12-05") == ("2026-11-23", "2026-11-28")   # a week → the week before
    assert previous_range("2026-11-01", "2026-11-30") == ("2026-10-02", "2026-10-31")


def test_trends_against_the_period_before():
    now = _summary([_rep("A", "Alex Example", 1, 120, 70, 25, 15, 3)])
    before = _summary([_rep("A", "Alex Example", 1, 100, 60, 20, 12, 2)])
    f = build_facts(now, before)
    sales = next(s for s in f["office_steps"] if s["key"] == "sales")
    assert sales["rag"] == "green" and sales["trend"] == "up" and sales["before"] == 2.0
    assert build_facts(now)["office_steps"][0]["trend"] is None


def test_office_sign_ups_from_closed_judged_on_a_3_piece_day():
    f = build_facts(_summary([_rep("A", "Alex Example", 1, 120, 70, 25, 15, 3)]))
    r = next(x for x in f["office_rates"] if x["key"] == "pitches_closed>sales")
    assert r["target"] == 20 and r["rag"] == "green"


def test_breakdown_context_is_passed_to_the_ai():
    import inspect
    from routes import daily_breakdown
    src = inspect.getsource(daily_breakdown.daily_breakdown)
    assert 'body.get("context")' in src and "never change or invent" in src


def test_breakdown_number_gap_keeps_its_own_aim():
    from routes.sector import clean_breakdown, GAP_LABELS
    b = clean_breakdown({"gap": "num_pitched", "gap_target": "20", "know_metric": "pitched", "know_target": 20})
    assert b["gap"] == "num_pitched" and b["gap_target"] == 20 and GAP_LABELS["num_pitched"] == "Not enough pitched"
    r = clean_breakdown({"gap": "pitched_closed", "gap_target": 20})
    assert r["gap"] == "pitched_closed" and r["gap_target"] is None
