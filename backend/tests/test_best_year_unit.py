"""The Best Year sheet (routes/best_year.py)."""
import asyncio
import re
import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import routes.best_year as by  # noqa: E402
from core.connector_data import BLOCKED_AREAS  # noqa: E402


def test_answers_are_cut_to_the_sheet():
    out = by.clean_answers({"memories": ["a", 5, "c"], "lesson": "x", "nope": ["y"]})
    assert out == {"memories": ["a", ""], "lesson": [""]}
    with pytest.raises(HTTPException):
        by.clean_answers(None)


def test_app_and_server_ask_the_same_questions():
    src = (BACKEND_DIR.parent / "frontend/src/content/bestYear.ts").read_text()
    pairs = re.findall(r"key: '(\w+)', n: (\d)", src)
    assert {k: int(n) for k, n in pairs} == by.FIELDS


def test_each_person_only_sees_their_own(monkeypatch):
    from mongomock_motor import AsyncMongoMockClient
    monkeypatch.setattr(by, "db", AsyncMongoMockClient()["best_year_test"])
    who = {}

    async def fake_user(_req):
        return who["user"]
    monkeypatch.setattr(by, "get_current_user", fake_user)

    class Req:
        def __init__(self, body=None):
            self._b = body

        async def json(self):
            return self._b

    async def run():
        who["user"] = {"id": "u1", "office_id": "o1"}
        await by.save_sheet(Req({"answers": {"proud": ["Mine"]}}))
        await by.save_sheet(Req({"answers": {"lesson": ["Later"]}}))
        mine = (await by.my_sheet(Req()))["answers"]
        assert mine["proud"] == ["Mine"] and mine["lesson"] == ["Later"]
        who["user"] = {"id": "admin", "role": "admin", "office_id": "o1"}
        assert (await by.my_sheet(Req()))["answers"]["proud"] == [""]
        who["user"] = {"id": "v", "is_viewer": True}
        with pytest.raises(HTTPException):
            await by.save_sheet(Req({"answers": {}}))
    asyncio.run(run())
    assert "best_year_sheets" in BLOCKED_AREAS
