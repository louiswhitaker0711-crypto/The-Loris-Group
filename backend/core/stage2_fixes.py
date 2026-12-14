"""The Owner's Stage 2 decisions (11 Dec 2026), healed into live content.

  • GRASP's A is Accountability, not Attitude: in the COD, the Campaign
    Knowledge playbook, the Coaching library and the Manual.
  • Breakeven in the COD's Profitability item is the app's own sum (weekly
    needs ÷ (a Gold up-front fee + 75% of The Round fee)), not "÷ £12".

Exact-text replacements only, so a line an Admin has reworded is left alone.
Idempotent: safe on every boot (wired into core/content_fixes.run_content_fixes).
The seed files carry the new text already.
"""
from __future__ import annotations

import logging

logger = logging.getLogger(__name__)

_OLD_A_BLOCK = (
    "### A — Attitude\n\n"
    "- Optimistic and positive approach towards our work and peers\n"
    "- Fearless, winning mentality — ready to face challenges\n"
    "- Solution orientated\n"
    "- Student mentality and enthusiasm towards learning\n"
    "- Developing emotional intelligence\n"
    "- Have Fun & Promote Positives"
)
NEW_A_BLOCK = (
    "### A — Accountability\n\n"
    "- Things go wrong: then what? Owning the part that's ours\n"
    "- Doing what we said we'd do, for ourselves and others\n"
    "- Solution orientated: a fix, never an excuse\n"
    "- Acting on what we can control without waiting to be told"
)

REPLACEMENTS: list[tuple[str, str]] = [
    (_OLD_A_BLOCK, NEW_A_BLOCK),
    ("Responsibility · Attitude · Systems", "Responsibility · Accountability · Systems"),
    ("Responsibility, Attitude, Systems", "Responsibility, Accountability, Systems"),
    ("Bring the Attitude: optimistic, solution orientated, a student mentality — have fun and promote positives.",
     "Hold yourself Accountable: when things go wrong, own the part that's yours and act on it — a fix, never an excuse."),
    ("Breakeven is your needs divided by £12 — the up-front fee for a Silver, the lowest-paying sign-up — "
     "turned into sign-ups a week.",
     "Breakeven is your weekly needs divided by a Gold up-front fee plus 75% of The Round fee, turned into "
     "sign-ups a week. The Hub works it out from your monthly goal planner."),
]


def apply(v):
    """The replacements on a string, list or dict (recursively)."""
    if isinstance(v, str):
        for old, new in REPLACEMENTS:
            if old in v:
                v = v.replace(old, new)
        return v
    if isinstance(v, list):
        return [apply(x) for x in v]
    if isinstance(v, dict):
        return {k: apply(x) for k, x in v.items()}
    return v


_FIELDS = ("trainee_content", "leader_content", "what_good_looks_like", "leader_coaching_notes", "body",
           "summary", "key_points", "expected_outcome", "content")


async def run(db) -> int:
    fixed = 0
    rx = {"$regex": "Responsibility[ ,·]+Attitude|A — Attitude|Bring the Attitude|divided by £12"}
    for coll in (db.training_modules, db.product_knowledge_topics, db.coaching_impacts, db.training_manual):
        async for doc in coll.find({"$or": [{k: rx} for k in _FIELDS]}):
            upd = {k: apply(doc[k]) for k in _FIELDS if k in doc and apply(doc[k]) != doc[k]}
            if upd:
                await coll.update_one({"_id": doc["_id"]}, {"$set": upd})
                fixed += 1
    if fixed:
        logger.info(f"stage2_fixes: GRASP / breakeven text updated on {fixed} live docs")
    return fixed
