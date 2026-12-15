"""Area briefs under a sector's postcode (the Owner, 15 Dec 2026).

See core/area_brief.py for how a brief is made and kept.

  GET    /api/area-brief?postcode=HX6 2          the brief (starts making one if needed)
  POST   /api/area-brief/refresh   {postcode}    Admin: make it again now
  POST   /api/area-brief/notes     {postcode, text}   anyone: add what they found on the doors
  DELETE /api/area-brief/notes/{note_id}?postcode=    whoever wrote it, or an Admin
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from auth import get_current_user
from core import area_brief as ab
from core.rate_limit import take_ai_quota

router = APIRouter()

_SHOWN = ("key", "status", "summary", "who", "milkmen", "doors", "sources", "made_at", "notes")


def _is_admin(user: dict) -> bool:
    return (user.get("role") or "").lower() == "admin" or bool(user.get("is_super_admin"))


def _out(doc: dict, user: dict) -> dict:
    out = {k: doc.get(k) for k in _SHOWN}
    out["notes"] = [{**n, "mine": n.get("by_id") == str(user.get("id"))} for n in (doc.get("notes") or [])]
    for n in out["notes"]:
        n.pop("by_id", None)
    place = doc.get("place") or {}
    out["wards"] = place.get("wards") or []
    out["can_refresh"] = _is_admin(user) and not user.get("is_viewer")
    return out


@router.get("/area-brief")
async def get_brief(request: Request, postcode: str = ""):
    user = await get_current_user(request)
    doc = await ab.get_or_start(user.get("office_id"), postcode, may_start=not user.get("is_viewer"))
    return _out(doc, user)


@router.post("/area-brief/refresh")
async def refresh(request: Request):
    user = await get_current_user(request)
    if not _is_admin(user) or user.get("is_viewer"):
        raise HTTPException(status_code=403, detail="Only an Admin can refresh an area brief")
    body = await request.json()
    key = ab.brief_key(body.get("postcode"))
    if not key:
        raise HTTPException(status_code=400, detail="Give a postcode sector, like HX6 2")
    if ab.is_running(user.get("office_id"), key):
        return {"key": key, "status": "making"}
    take_ai_quota(user)  # per-person hourly AI cap (core/rate_limit.py)
    ab._start(user.get("office_id"), key, by=str(user.get("id")))
    return {"key": key, "status": "making"}


@router.post("/area-brief/notes")
async def add_note(request: Request):
    user = await get_current_user(request)
    if user.get("is_viewer"):
        raise HTTPException(status_code=403, detail="Read-only account")
    body = await request.json()
    try:
        note = await ab.add_note(user.get("office_id"), body.get("postcode"), body.get("text"), user)
    except ValueError as ex:
        raise HTTPException(status_code=400, detail=str(ex))
    note = {**note, "mine": True}
    note.pop("by_id", None)
    return note


@router.delete("/area-brief/notes/{note_id}")
async def delete_note(note_id: str, request: Request, postcode: str = ""):
    user = await get_current_user(request)
    if user.get("is_viewer"):
        raise HTTPException(status_code=403, detail="Read-only account")
    try:
        ok = await ab.delete_note(user.get("office_id"), postcode, note_id, user, _is_admin(user))
    except PermissionError as ex:
        raise HTTPException(status_code=403, detail=str(ex))
    if not ok:
        raise HTTPException(status_code=404, detail="Note not found")
    return {"ok": True}
