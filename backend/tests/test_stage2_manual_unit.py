"""The Stage 2 days (core/stage2_manual.py) and the GRASP / breakeven fix."""
from core import cod_calendar as cal
from core import stage2_manual as s2
from core import stage2_fixes as fx


def _items(names, part=None):
    return [{"module_id": f"m{i}", "topic": n, "part": part} for i, n in enumerate(names)]


def test_every_calendar_day_has_content_in_order():
    seen = {}
    for i, names in enumerate(cal.PLAN):
        part = None
        if names == ["The 8 Steps"]:
            seen["8"] = seen.get("8", 0) + 1
            part = seen["8"]
        c = s2.content_for(_items(names, part))
        assert c is s2.DAYS[i], names


def test_days_are_9_to_19():
    assert s2.day_number(1) == 9 and s2.day_number(len(cal.PLAN)) == 19
    assert s2.calendar_day(9) == 1


def test_quiz_shape_and_marking():
    for d in s2.DAYS:
        assert len(d["quiz"]) == 3
        for q in d["quiz"]:
            assert 0 <= q["answer"] < len(q["options"])
        right = [q["answer"] for q in d["quiz"]]
        assert s2.mark(d, right)["passed"] is True
        wrong = [(a + 1) % len(q["options"]) for a, q in zip(right, d["quiz"])]
        assert s2.mark(d, wrong)["passed"] is False
        assert "answer" not in s2.public(d)["quiz"][0]


def test_owner_decisions_in_the_content():
    text = str(s2.DAYS)
    assert "A · Accountability" in text and "Attitude:" not in text
    assert "£12" not in text and "75% of The Round" in text
    assert "8 Gold in 3 days" not in text
    for name in ("Assumptive", "This-or-this", "Hookline", "Neighbours"):
        assert name in text


def test_pair_with_one_item_missing_still_matches():
    c = s2.content_for(_items(["Close Variations"]))
    assert c is s2.DAYS[0]


def test_grasp_and_breakeven_fix():
    old = ("Getting with the Right People · Responsibility · Attitude · Systems · Profit. "
           "Breakeven is your needs divided by £12 — the up-front fee for a Silver, the lowest-paying sign-up — "
           "turned into sign-ups a week.")
    new = fx.apply(old)
    assert "Accountability" in new and "£12" not in new and "75% of The Round" in new
    assert fx.apply(new) == new
    assert fx.apply("Edited by an Admin: Attitude matters") == "Edited by an Admin: Attitude matters"
