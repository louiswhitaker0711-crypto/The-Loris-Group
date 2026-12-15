"""Area briefs (core/area_brief.py): the sector key, the postcode lookup, the
model's JSON, caching and the team's notes. No network, no model."""
import asyncio
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from mongomock_motor import AsyncMongoMockClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import database  # noqa: E402
from core import area_brief as ab  # noqa: E402


def _run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


@pytest.fixture
def mdb(monkeypatch):
    db = AsyncMongoMockClient()["area_brief_test"]
    monkeypatch.setattr(database, "db", db)
    ab._running.clear()
    return db


def test_brief_key_is_the_postcode_sector():
    assert ab.brief_key("hx6 2") == "HX6 2"
    assert ab.brief_key("HX62AB") == "HX6 2"
    assert ab.brief_key("ls6 1ab") == "LS6 1"
    assert ab.brief_key("EC1A 1BB") == "EC1A 1"
    assert ab.brief_key("HX6") == ""          # a whole district is too big
    assert ab.brief_key("") == ""


def test_postcodes_summarised_to_wards_and_neighbourhoods():
    rows = [
        {"postcode": "HX6 2AB", "admin_ward": "Sowerby Bridge", "msoa": "Calderdale 017",
         "codes": {"msoa": "E02002260"}, "lsoa": "Calderdale 017C", "latitude": 53.71, "longitude": -1.91,
         "admin_district": "Calderdale", "region": "Yorkshire and The Humber"},
        {"postcode": "HX6 2CD", "admin_ward": "Sowerby Bridge", "msoa": "Calderdale 017",
         "lsoa": "Calderdale 017D", "latitude": 53.72, "longitude": -1.92},
        {"postcode": "HX6 3EF", "admin_ward": "Ryburn", "msoa": "Calderdale 020"},  # another sector
    ]
    loc = ab.summarise_postcodes("HX6 2", rows)
    assert loc["found"] and loc["postcodes"] == 2
    assert loc["wards"] == ["Sowerby Bridge"]
    assert loc["msoas"] == [{"name": "Calderdale 017", "code": "E02002260"}]
    assert loc["district"] == "Calderdale" and loc["centre"] == {"lat": 53.715, "lng": -1.915}
    assert ab.summarise_postcodes("ZZ9 9", rows) == {"found": False, "key": "ZZ9 9"}


def test_prompt_carries_the_place_the_rules_and_the_teams_notes():
    loc = {"postcodes": 2, "wards": ["Sowerby Bridge"], "msoas": [{"name": "Calderdale 017", "code": "E02002260"}],
           "district": "Calderdale", "region": "Yorkshire and The Humber"}
    p = ab.build_prompt("HX6 2", loc, [{"text": "Lots of McQueens bottles out"}], datetime(2026, 12, 15))
    assert "HX6 2" in p and "E02002260" in p and "Sowerby Bridge" in p
    assert "Lots of McQueens bottles out" in p and "trust this over the web" in p
    assert "Every door still gets knocked" in p and "comfortable using the app" in p
    assert "Tuesday 15 December 2026" in p
    assert "no info dumps" in p and "at most 4 bullets" in p and "don't repeat it back" in p


def test_parse_brief_keeps_it_short():
    long = '{"summary": "S", "who": ["a","b","c","d","e"], "milkmen": ["m1","m2","m3"], "doors": ["1","2","3","4","5","6"]}'
    b = ab.parse_brief(long)
    assert len(b["who"]) == 3 and len(b["milkmen"]) == 2 and len(b["doors"]) == 4


def test_parse_brief_takes_the_json_and_drops_citation_tags():
    text = ('Here it is: {"summary": "Mixed sector, <cite index=\\"1\\">lots of renters</cite>.", '
            '"who": ["About 4,300 households", ""], "milkmen": ["McQueens nearby"], "doors": ["Build the basket"]}')
    b = ab.parse_brief(text)
    assert b["summary"] == "Mixed sector, lots of renters."
    assert b["who"] == ["About 4,300 households"] and b["doors"] == ["Build the basket"]
    assert ab.parse_brief("no json here") is None
    assert ab.parse_brief('{"summary": "", "who": [], "doors": []}') is None


def test_fresh_for_six_months_only_and_remade_in_a_new_style():
    now = datetime.now(timezone.utc)
    ok = {"status": "ready", "style": ab.STYLE, "made_at": (now - timedelta(days=30)).isoformat()}
    assert not ab.is_fresh({**ok, "style": ab.STYLE - 1}) and not ab.is_fresh({k: v for k, v in ok.items() if k != "style"})
    old = {"status": "ready", "made_at": (now - timedelta(days=200)).isoformat()}
    assert ab.is_fresh(ok) and not ab.is_fresh(old) and not ab.is_fresh({"status": "failed"})


def test_make_saves_the_brief_and_sources(mdb, monkeypatch):
    async def fake_locate(key):
        return {"found": True, "key": key, "postcodes": 5, "wards": ["Example Ward"], "msoas": []}

    async def fake_claude(prompt):
        assert "Example Ward" in prompt
        return {"text": '{"summary": "A short read.", "who": ["Who"], "milkmen": ["None found"], "doors": ["Knock"]}',
                "sources": [{"title": "ONS", "url": "https://www.ons.gov.uk/x"}]}

    monkeypatch.setattr(ab, "locate", fake_locate)
    monkeypatch.setattr(ab, "_ask_claude", fake_claude)
    out = _run(ab.make("o1", "HX6 2"))
    assert out["status"] == "ready"
    doc = _run(mdb.area_briefs.find_one({"office_id": "o1", "key": "HX6 2"}))
    assert doc["summary"] == "A short read." and doc["sources"][0]["url"].startswith("https://")
    assert doc["notes"] == []


def test_a_bad_answer_marks_it_failed_and_unknown_postcodes_not_found(mdb, monkeypatch):
    async def found(key):
        return {"found": True, "key": key, "postcodes": 1, "wards": [], "msoas": []}

    async def junk(prompt):
        return {"text": "sorry", "sources": []}

    monkeypatch.setattr(ab, "locate", found)
    monkeypatch.setattr(ab, "_ask_claude", junk)
    assert _run(ab.make("o1", "HX6 2"))["status"] == "failed"

    async def missing(key):
        return {"found": False, "key": key}

    monkeypatch.setattr(ab, "locate", missing)
    assert _run(ab.make("o1", "ZZ9 9"))["status"] == "not_found"


def test_get_or_start_starts_once_and_serves_the_stored_one(mdb, monkeypatch):
    started = []
    monkeypatch.setattr(ab, "_start", lambda office, key, by="auto": started.append(key))
    out = _run(ab.get_or_start("o1", "hx6 2ab"))
    assert started == ["HX6 2"] and out["key"] == "HX6 2"
    _run(mdb.area_briefs.insert_one({"office_id": "o1", "key": "LS6 1", "status": "ready", "summary": "Hi", "style": ab.STYLE,
                                     "made_at": datetime.now(timezone.utc).isoformat(), "notes": []}))
    out = _run(ab.get_or_start("o1", "LS6 1"))
    assert out["status"] == "ready" and out["summary"] == "Hi" and started == ["HX6 2"]
    # A read-only look never starts one, and another office has its own.
    _run(ab.get_or_start("o1", "WF4 2", may_start=False))
    assert started == ["HX6 2"]
    assert _run(ab.get_or_start("o2", "LS6 1"))["status"] != "ready"


def test_the_daily_cap_stops_new_briefs(mdb, monkeypatch):
    started = []
    monkeypatch.setattr(ab, "_start", lambda office, key, by="auto": started.append(key))
    today = ab._today()
    for i in range(ab.DAILY_CAP):
        _run(mdb.area_briefs.insert_one({"office_id": "o1", "key": f"AB{i} 1", "started_on": today}))
    out = _run(ab.get_or_start("o1", "HX6 2"))
    assert out["status"] == "cap" and started == []


def test_notes_added_and_only_the_writer_or_an_admin_removes_one(mdb):
    me, other = {"id": "u1", "name": "Example Person"}, {"id": "u2", "name": "Sample Other"}
    n = _run(ab.add_note("o1", "HX6 2AB", "  Lots of   McQueens bottles ", me))
    assert n["text"] == "Lots of McQueens bottles" and n["by_name"] == "Example"
    doc = _run(mdb.area_briefs.find_one({"office_id": "o1", "key": "HX6 2"}))
    assert [x["text"] for x in doc["notes"]] == ["Lots of McQueens bottles"]
    with pytest.raises(PermissionError):
        _run(ab.delete_note("o1", "HX6 2", n["id"], other, is_admin=False))
    assert _run(ab.delete_note("o1", "HX6 2", n["id"], other, is_admin=True))
    with pytest.raises(ValueError):
        _run(ab.add_note("o1", "HX6", "district only", me))


def test_two_joined_postcodes_give_a_brief_each_and_one_sector_once():
    from routes.sector import postcode_parts
    keys = lambda v: list(dict.fromkeys(k for k in map(ab.brief_key, postcode_parts(v)) if k))  # noqa: E731
    assert keys("HX6 2 + HX6 3") == ["HX6 2", "HX6 3"]
    assert keys("HX6 2AB + HX6 2CD") == ["HX6 2"]
