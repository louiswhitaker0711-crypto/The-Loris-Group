"""The weekly review on Bells (core/weekly_review.py)."""
from datetime import datetime

from core.weekly_review import build_review, review_span, week_label


def _day(st="in", silver=0, gold=0, rnd=0):
    return {"status": st, "under30": silver, "over30": gold, "memberships": rnd}


def test_which_week():
    assert review_span(datetime(2026, 12, 12, 18)) == {"week_ending": "2026-12-13", "upto": 5, "complete": True}   # Sat
    assert review_span(datetime(2026, 12, 13, 10))["week_ending"] == "2026-12-13"                                 # Sun
    assert review_span(datetime(2026, 12, 14, 10))["week_ending"] == "2026-12-13"                                 # Mon: last week
    wed = review_span(datetime(2026, 12, 16, 12))
    assert wed == {"week_ending": "2026-12-20", "upto": 1, "complete": False}                                    # so far, to Tue
    assert review_span(datetime(2026, 12, 16, 21))["upto"] == 2                                                   # tonight counts
    assert week_label("2026-12-13", 5, True) == "week ending 12 Dec"


def test_office_and_positives_only():
    a = {"user_id": "a", "user_name": "Alex Example", "weekly_goal": 15,
         "days": [_day(gold=4, rnd=3), _day(gold=3, rnd=3), _day(gold=4, rnd=3), _day(gold=3, rnd=2), _day(gold=3, rnd=3), _day("ab")]}
    b = {"user_id": "b", "user_name": "Sam Example", "days": [_day(silver=1), _day(), _day(), _day("ab"), _day("ab"), _day("ab")]}
    last = [{"user_id": "a", "days": [_day(gold=2)] * 5}, {"user_id": "b", "days": [_day(gold=1)] * 3}]
    r = build_review(now_entries=[a, b], last_entries=last, upto=5, complete=True, names={"a": "Alex", "b": "Sam"},
                     best_week_before={"a": 12, "b": 3}, ever_gold_before={"a"})
    o = r["office"]
    assert o["sign_ups"] == 18 and o["last_week"] == 13 and o["change"] == 5
    assert o["piece_average"] == 2.2 and o["piece_average_band"] == "amber"
    assert o["gold_pct"] == 94 and o["to_wall_goal"] == 182
    alex = [p for p in r["positives"] if p["name"] == "Alex" and p["why"] != "top 1"][0]["why"]
    assert "Green week" in alex and "best week ever" in alex and "hit their weekly goal" in alex and "first ever Gold" not in alex
    assert all(p["sign_ups"] > 0 for p in r["positives"])
