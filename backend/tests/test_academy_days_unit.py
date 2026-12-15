"""A new start's Academy days read In office on Bells (core/academy_days.py)."""
import asyncio
from datetime import date

from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

from core.academy_days import academy_dates, mark_academy_days, should_mark


def test_academy_dates_skip_sunday():
    assert academy_dates(date(2026, 12, 14)) == [date(2026, 12, 14), date(2026, 12, 15), date(2026, 12, 16)]
    assert academy_dates(date(2026, 12, 12)) == [date(2026, 12, 12), date(2026, 12, 14), date(2026, 12, 15)]


def test_only_blank_days_without_sign_ups_change():
    assert should_mark({"status": "off"}) and should_mark({"status": "in"}) and should_mark(None)
    assert not should_mark({"status": "ns"}) and not should_mark({"status": "ab"})
    assert not should_mark({"status": "in", "over30": 1})


def test_marks_mon_tue_and_respects_a_hand_change(monkeypatch):
    import owneriq_performance
    database = AsyncMongoMockClient()["academy_days"]
    monkeypatch.setattr(owneriq_performance, "db", database)
    uid = ObjectId()
    run = asyncio.run
    run(database.users.insert_one({"_id": uid, "office_id": "o1", "name": "Example Person", "role": "trainee"}))
    run(database.new_hires.insert_one({"trainee_user_id": str(uid), "start_date": "2026-12-14"}))
    assert run(mark_academy_days(database, date(2026, 12, 15))) == 2
    e = run(database.bells_entries.find_one({"user_id": str(uid), "week_ending": "2026-12-20"}))
    assert [d["status"] for d in e["days"][:3]] == ["pc", "pc", "off"]
    # The Owner sets Tuesday back by hand: it stays as they set it.
    e["days"][1]["status"] = "in"
    run(database.bells_entries.update_one({"_id": e["_id"]}, {"$set": {"days": e["days"]}}))
    assert run(mark_academy_days(database, date(2026, 12, 16))) == 1     # only Wednesday is new
    e = run(database.bells_entries.find_one({"user_id": str(uid)}))
    assert [d["status"] for d in e["days"][:3]] == ["pc", "in", "pc"]
