"""The Best Year (the Owner, 23 Dec 2026): an end-of-year sheet each person
fills in on their own phone, opened from a leaders' meeting run-through
(`SHEET: best-year`), from Home on the day, and from the monthly goal planner.

Each person only ever reads and writes their own sheet. It's personal, so no
route returns anyone else's and the Claude connector can't open it either
(BLOCKED_AREAS in core/connector_data.py).

    GET /api/best-year    your sheet
    PUT /api/best-year    {answers: {key: [text, ...]}}   only the keys sent change
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, HTTPException, Request

from auth import get_current_user
from database import db

router = APIRouter()

YEAR = 2026     # the year being looked back on
MAX_TEXT = 1000
# Question key → how many answers. Same as frontend/src/content/bestYear.ts.
FIELDS = {"memories": 2, "grateful": 3, "lesson": 1, "proud": 1,
          "places": 3, "help": 2, "better": 1, "forward": 2, "try": 3}


def clean_answers(raw: Any) -> dict:
    """Known questions only, each cut to its number of answers."""
    if not isinstance(raw, dict):
        raise HTTPException(status_code=400, detail="Send the answers as an object")
    out = {}
    for key, n in FIELDS.items():
        if key in raw:
            vals = raw[key] if isinstance(raw[key], list) else []
            vals = [v[:MAX_TEXT] if isinstance(v, str) else "" for v in vals[:n]]
            out[key] = vals + [""] * (n - len(vals))
    return out


def full(answers: Any) -> dict:
    return {k: [""] * n for k, n in FIELDS.items()} | clean_answers(answers or {})


@router.get("/best-year")
async def my_sheet(request: Request):
    user = await get_current_user(request)
    doc = await db.best_year_sheets.find_one({"user_id": str(user["id"]), "year": YEAR}, {"_id": 0}) or {}
    return {"year": YEAR, "answers": full(doc.get("answers"))}


@router.put("/best-year")
async def save_sheet(request: Request):
    user = await get_current_user(request)
    if user.get("is_viewer"):
        raise HTTPException(status_code=403, detail="This account can only look")
    body = await request.json()
    answers = clean_answers(body.get("answers") if isinstance(body, dict) else None)
    now = datetime.now(timezone.utc).isoformat()
    await db.best_year_sheets.update_one(
        {"user_id": str(user["id"]), "year": YEAR},
        {"$set": {**{f"answers.{k}": v for k, v in answers.items()},
                  "office_id": user.get("office_id"), "updated_at": now},
         "$setOnInsert": {"created_at": now}},
        upsert=True)
    return {"ok": True}
