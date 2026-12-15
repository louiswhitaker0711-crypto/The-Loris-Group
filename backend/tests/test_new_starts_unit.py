"""Set up today's new starts (routes/new_starts.py): starter passwords are
easy to read out and long enough, emails are checked, codes are stored hashed."""
import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from auth import MIN_PASSWORD_LENGTH  # noqa: E402
from routes.new_starts import starter_password, token_hash, clean_email, _WORDS  # noqa: E402


def test_starter_passwords_are_long_enough_and_easy_to_say():
    for _ in range(200):
        pw = starter_password()
        assert len(pw) >= MIN_PASSWORD_LENGTH
        word, digits = pw.split("-")[0], pw.split("-")[1]
        assert word in _WORDS
        assert digits.isdigit() and len(digits) >= 4


def test_codes_are_stored_as_a_hash_not_the_code():
    h = token_hash("abc")
    assert h != "abc" and len(h) == 64
    assert token_hash("abc") == h and token_hash("abd") != h


def test_emails_are_tidied_and_checked():
    assert clean_email("  Sam@Example.ORG ") == "sam@example.org"
    for bad in ["", "sam", "sam@", "sam@example", "two words@example.org"]:
        with pytest.raises(HTTPException):
            clean_email(bad)


def test_room_code_ends_at_midnight_uk_time():
    from datetime import datetime, timezone
    from routes.new_starts import _midnight_utc
    end = datetime.fromisoformat(_midnight_utc())
    now = datetime.now(timezone.utc)
    assert now < end and (end - now).total_seconds() <= 25 * 3600


# ── QR sign-up: a second tap signs in, one account each (the Owner, 14 Dec 2026) ──

def _signup_env(monkeypatch):
    import asyncio
    from datetime import datetime, timedelta, timezone
    from mongomock_motor import AsyncMongoMockClient
    from starlette.requests import Request
    from fastapi import Response
    import routes.new_starts as ns
    database = AsyncMongoMockClient()["signup_test"]
    monkeypatch.setattr(ns, "db", database)

    async def fake_training(*a, **k):
        return {"id": "hire"}
    monkeypatch.setattr(ns, "create_training_record", fake_training)
    end = (datetime.now(timezone.utc) + timedelta(hours=5)).isoformat()
    asyncio.run(database.room_codes.insert_one({"code": "ROOM1", "office_id": "o1", "closed_at": None, "expires_at": end}))
    req = lambda: Request({"type": "http", "method": "POST", "path": "/x", "query_string": b"", "headers": [],  # noqa: E731
                           "client": ("10.0.0.9", 1)})
    def call(**body):
        return asyncio.run(ns.signup(ns.SignupBody(code="ROOM1", **body), req(), Response()))
    return ns, database, call


def test_second_tap_with_same_password_signs_in(monkeypatch):
    ns, database, call = _signup_env(monkeypatch)
    first = call(name="Example Person", email="ex@example.org", password="a-good-password-1")
    again = call(name="Example Person", email="ex@example.org", password="a-good-password-1")
    assert again["id"] == first["id"] and again["token"]
    import asyncio
    assert asyncio.run(database.users.count_documents({})) == 1
    with pytest.raises(HTTPException) as e:
        call(name="Example Person", email="ex@example.org", password="wrong-password-99")
    assert "sign in" in e.value.detail


def test_same_name_another_email_is_stopped(monkeypatch):
    ns, database, call = _signup_env(monkeypatch)
    call(name="Example Person", email="ex@example.org", password="a-good-password-1")
    with pytest.raises(HTTPException) as e:
        call(name="example person", email="other@example.org", password="a-good-password-1")
    assert "e•••@example.org" in e.value.detail


def test_first_week_dates_skip_sunday():
    from routes.new_starts import first_week_dates
    assert first_week_dates("2026-12-14") == ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17",
                                              "2026-12-18", "2026-12-19", "2026-12-21", "2026-12-22"]


def test_my_first_week_lists_what_they_learn(monkeypatch):
    import asyncio
    from datetime import datetime
    from mongomock_motor import AsyncMongoMockClient
    import routes.new_starts as ns
    import auth
    database = AsyncMongoMockClient()["first_week"]
    monkeypatch.setattr(ns, "db", database)
    run = asyncio.run
    run(database.new_hires.insert_one({"id": "h1", "trainee_user_id": "u1", "start_date": datetime.now(ns.APP_TZ).date().isoformat()}))
    run(database.daily_assessments.insert_many([{"id": "a3", "new_hire_id": "h1", "day_number": 3}]))
    run(database.delivery_checklist.insert_many([
        {"assessment_id": "a3", "topic": "Introduction", "category": "5 Steps", "manual_item_id": "D3-01"},
        {"assessment_id": "a3", "topic": "Hit your doors", "category": "KPIs", "manual_item_id": "D3-02"}]))

    async def me(_request):
        return {"id": "u1", "new_hire_id": "h1"}
    monkeypatch.setattr(auth, "get_current_user", me)
    out = run(ns.my_first_week(None))
    assert out["active"] and len(out["days"]) == 8
    assert out["days"][2]["learn"] == ["Introduction"]          # KPIs aren't things to learn
