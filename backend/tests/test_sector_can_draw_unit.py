"""Who sees the map's drawing tools on a past sector (routes/sector.can_draw_on)."""
from datetime import timedelta

from routes.sector import can_draw_on

SEC = {"leader_id": "lead", "member_ids": ["ba", "coach"]}


def _d(n):
    return timedelta(days=n)


def test_admin_marks_off_any_sector_in_the_last_fortnight():
    admin = {"role": "admin"}
    assert can_draw_on(_d(3), admin, "owner", SEC, False, True)
    assert can_draw_on(_d(14), admin, "owner", SEC, False, True)
    assert not can_draw_on(_d(15), admin, "owner", SEC, False, True)


def test_coach_in_the_sector_for_a_fortnight_ba_day_and_day_after():
    assert can_draw_on(_d(3), {"role": "leader"}, "coach", SEC, False, False)
    assert not can_draw_on(_d(3), {"role": "leader"}, "stranger", SEC, False, False)
    assert can_draw_on(_d(1), {"role": "trainee"}, "ba", SEC, False, False)
    assert not can_draw_on(_d(2), {"role": "trainee"}, "ba", SEC, False, False)
    assert not can_draw_on(_d(-1), {"role": "admin"}, "owner", SEC, False, True)
