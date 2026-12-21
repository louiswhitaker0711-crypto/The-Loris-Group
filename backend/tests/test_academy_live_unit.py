"""The Academy Home's settings and Quiz time (routes/academy_live.py)."""
import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from routes.academy_live import clean_settings, earnings, points_for, standings, view  # noqa: E402


def test_earnings_are_gold_plus_round_and_week4_on_three_in_four():
    e = earnings(None)
    assert e["per_sign_up"] == 32  # £20 + 75% × £8 + 75% × £8
    assert [w["week"] for w in e["weeks"]] == [576, 768, 960, 1152]


def test_earnings_follow_the_office_rates():
    e = earnings({"fee_target": 24, "fee_membership": 8, "retention_target": 8})
    assert e["per_sign_up"] == 36


def test_settings_keep_what_counts():
    out = clean_settings({
        "owner_note": "  Welcome  ", "day2_time": "10.30", "wed_time": "", "day2_bring": "Notebook",
        "stories": [
            {"name": "Example Person", "role": "Coach", "text": "My first week…"},
            {"name": "", "text": "no name, dropped"},
            {"name": "Example Two", "video_url": "http://not-https.example.org"},
            {"name": "Example Three", "video_url": "https://video.example.org/x"},
        ],
    })
    assert out["owner_note"] == "Welcome" and out["day2_time"] == "10:30"
    assert [s["name"] for s in out["stories"]] == ["Example Person", "Example Three"]
    assert all(s["id"] for s in out["stories"])


def test_bad_time_is_refused():
    with pytest.raises(HTTPException):
        clean_settings({"day2_time": "half ten"})


def test_points_reward_right_and_fast():
    assert points_for(True, 0, 20) == 1000
    assert points_for(True, 10, 20) == 750
    assert points_for(True, 20, 20) == 500
    assert points_for(False, 1, 20) == 0
    assert points_for(True, 30, 20) == 0


def _session(status="question"):
    return {"id": "s1", "day": 1, "quiz_id": "q1", "n": 8, "status": status, "q": 0, "correct": 2,
            "seconds": 20, "players": {
                "a": {"name": "Ann", "answers": {"0": {"a": 2, "right": True, "points": 900}}},
                "b": {"name": "Ben", "answers": {"0": {"a": 1, "right": False, "points": 0}}},
                "c": {"name": "Cal", "answers": {}},
            }}


def test_standings_best_first():
    rows = standings(_session())
    assert [r["name"] for r in rows] == ["Ann", "Ben", "Cal"]
    assert rows[0]["rank"] == 1 and rows[0]["points"] == 900


def test_players_dont_see_the_answer_until_its_revealed():
    v = view(_session(), {"id": "b", "role": "trainee"})
    assert v["counts"] is None and v["correct"] is None
    assert v["answered"] == 2 and v["my_answer"]["a"] == 1
    r = view(_session("reveal"), {"id": "b", "role": "trainee"})
    assert r["counts"] == [0, 1, 1, 0] and r["correct"] == 2


def test_the_host_sees_the_counts_live():
    v = view(_session(), {"id": "x", "role": "admin"})
    assert v["host"] and v["counts"] == [0, 1, 1, 0] and v["correct"] is None


def test_a_whole_quiz_saves_answers_into_the_workbook(monkeypatch):
    import asyncio
    from mongomock_motor import AsyncMongoMockClient
    import routes.academy_live as al

    db = AsyncMongoMockClient()["quiz_live_test"]
    monkeypatch.setattr(al, "db", db)
    host = {"id": "h1", "role": "admin", "name": "Example Owner", "office_id": "o1"}
    ann = {"id": "u1", "role": "trainee", "name": "Ann Example", "office_id": "o1"}
    who = {"user": host}

    async def fake_user(_req):
        return who["user"]
    monkeypatch.setattr(al, "get_current_user", fake_user)

    class Req:
        def __init__(self, body=None):
            self._b = body or {}

        async def json(self):
            return self._b

    async def run():
        s = await al.start_live(Req({"day": 1, "quiz_id": "q1", "n": 2}))
        sid = s["id"]
        who["user"] = ann
        await al.join_live(sid, Req())
        who["user"] = host
        await al.open_question(sid, Req({"q": 0, "correct": 2, "seconds": 20}))
        who["user"] = ann
        v = await al.answer(sid, Req({"q": 0, "a": 2}))
        assert v["my_answer"]["right"] and v["my_answer"]["points"] > 900
        # A second tap doesn't change a locked-in answer.
        v = await al.answer(sid, Req({"q": 0, "a": 1}))
        assert v["my_answer"]["a"] == 2
        who["user"] = host
        await al.end_live(sid, Req())
        wb = await db.academy_workbooks.find_one({"user_id": "u1", "day": 1})
        assert wb["quiz"]["q1"] == {"0": 2}
        who["user"] = ann
        with pytest.raises(HTTPException):
            await al.start_live(Req({"day": 1, "quiz_id": "q1", "n": 2}))

    asyncio.run(run())


def test_a_morning_meeting_quiz_is_for_everyone_and_skips_workbooks(monkeypatch):
    """Day 3 = a morning meeting quiz (the Owner, 21 Dec 2026): anyone in the
    office plays, the push goes to the whole office, nothing is saved into an
    Academy workbook."""
    import asyncio
    import sys as _sys
    import types
    from mongomock_motor import AsyncMongoMockClient
    import routes.academy_live as al

    db = AsyncMongoMockClient()["quiz_live_meeting_test"]
    monkeypatch.setattr(al, "db", db)
    host = {"id": "h1", "role": "admin", "name": "Example Owner", "office_id": "o1"}
    bob = {"id": "u2", "role": "leader", "name": "Bob Example", "office_id": "o1"}
    who = {"user": host}
    pushed = []

    async def fake_user(_req):
        return who["user"]
    monkeypatch.setattr(al, "get_current_user", fake_user)

    async def fake_push(uid, *_a, **_k):
        pushed.append(uid)
    fake = types.ModuleType("core.push")
    fake.send_push_to_user = fake_push
    monkeypatch.setitem(_sys.modules, "core.push", fake)

    class Req:
        def __init__(self, body=None):
            self._b = body or {}

        async def json(self):
            return self._b

    async def run():
        from bson import ObjectId
        h_id, b_id, gone_id = ObjectId(), ObjectId(), ObjectId()
        host["id"], bob["id"] = str(h_id), str(b_id)
        await db.users.insert_many([
            {"_id": h_id, "office_id": "o1", "name": "Example Owner"},
            {"_id": b_id, "office_id": "o1", "name": "Bob Example"},
            {"_id": gone_id, "office_id": "o1", "name": "Gone Example", "is_active": False},
            {"_id": ObjectId(), "office_id": "o2", "name": "Other Office"},
        ])
        s = await al.start_live(Req({"day": 3, "quiz_id": "xmas26", "n": 40}))
        assert pushed == [str(b_id)]
        sid = s["id"]
        who["user"] = bob
        await al.join_live(sid, Req())
        who["user"] = host
        await al.open_question(sid, Req({"q": 0, "correct": 1, "seconds": 15}))
        who["user"] = bob
        v = await al.answer(sid, Req({"q": 0, "a": 1}))
        assert v["my_answer"]["right"]
        who["user"] = host
        done = await al.end_live(sid, Req())
        assert done["status"] == "done" and done["board"][0]["name"] == "Bob"
        assert await db.academy_workbooks.count_documents({}) == 0

    asyncio.run(run())
