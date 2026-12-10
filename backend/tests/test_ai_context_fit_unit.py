"""The AI's picture keeps everyone it can, and always whoever is asked about."""
import json

import core.ai_context as ac
from core.ai_context import _fit, mentioned


def _row(name, big=False):
    pad = "x" * (3000 if big else 10)
    return {"name": name, "sign_ups_by_week": [1, 2], "kpis": pad, "development": pad, "recent_breakdowns": [pad]}


def test_mentioned_by_first_name_as_a_word():
    names = ["Lauren Example", "Liam Example", "Val Example"]
    assert mentioned(names, "What's Lauren's biggest gap?") == {"Lauren Example"}
    assert mentioned(names, "how's william doing") == set()


def test_detail_goes_before_people_and_focus_is_never_trimmed(monkeypatch):
    monkeypatch.setattr(ac, "MAX_CONTEXT_CHARS", 12_000)
    team = [_row(f"Person {i}", big=True) for i in range(8)]
    team[-1]["focus"] = True
    text = _fit({"team": team})
    out = json.loads(text)
    names = [r["name"] for r in out["team"]]
    assert "Person 7" in names                       # asked about: kept, in full
    kept = next(r for r in out["team"] if r["name"] == "Person 7")
    assert "recent_breakdowns" in kept and "kpis" in kept
    assert len(names) == 8                           # detail came off, nobody left out
