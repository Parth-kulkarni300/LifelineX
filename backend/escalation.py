"""
Server-side no-answer escalation. The citizen's browser has its own 30s timer,
but it never runs if the app is closed, so this sweeps Firestore directly.

Needs FIREBASE_SERVICE_ACCOUNT in .env: the path to a service-account key file.
"""

import asyncio
import os
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from .registry import compute_priority_score

SWEEP_SECONDS = 10
# Longer than the browser's 30s ring, so the two timers don't race
UNANSWERED_SECONDS = 45
# Answered, but no reply since: the app was closed or the citizen stopped responding
STALLED_SECONDS = 120

_status = "off: not started"


def get_status() -> str:
    return _status


def escalation_for(call: Dict[str, Any], idle_seconds: float, hazard_score: int) -> Optional[Dict[str, Any]]:
    """Fields to write if this call must be escalated, else None. idle_seconds = time since its last write."""
    if call.get("status") != "calling":
        return None

    answered = bool(call.get("answeredAt"))
    if idle_seconds < (STALLED_SECONDS if answered else UNANSWERED_SECONDS):
        return None

    note = (
        "Answered, then stopped responding before confirming safety — escalated for welfare check."
        if answered
        else "No answer — escalated by the server for welfare check."
    )
    tags = call.get("tags") or []
    triage = {
        "severity": "WARNING",
        "people_at_risk": 1,
        "injuries": None,
        "mobility_issue": "elderly" in tags or "wheelchair" in tags,
        "location_hint": call.get("addressNote"),
        "needs_tags": ["welfare_check"],
        "recommended_action": "Dispatch a physical welfare check and notify the emergency contact.",
        "confidence": 1.0,
        "reasoning": note,
    }
    # A reply that already reported trouble keeps its details
    previous = call.get("triage")
    if answered and previous:
        triage = {**previous, "reasoning": note}

    return {
        "status": "no_answer",
        "triage": triage,
        "priorityScore": compute_priority_score(
            {"status": "no_answer", "triage": triage, "tags": tags}, hazard_score=hazard_score
        ),
        "updatedAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
    }


def sweep(db) -> int:
    """Escalate every overdue call in active campaigns. Returns how many were escalated."""
    from google.cloud.firestore_v1.base_query import FieldFilter

    escalated = 0
    for campaign in db.collection("campaigns").where(filter=FieldFilter("status", "==", "active")).stream():
        hazard_score = int((campaign.to_dict() or {}).get("hazardScore") or 50)
        for snap in campaign.reference.collection("calls").where(filter=FieldFilter("status", "==", "calling")).stream():
            # update_time is Firestore's own clock, so a wrong clock on a phone can't skew this
            idle = (datetime.now(timezone.utc) - snap.update_time).total_seconds()
            patch = escalation_for(snap.to_dict() or {}, idle, hazard_score)
            if not patch:
                continue
            try:
                # Fails if the citizen wrote to the call after we read it
                snap.reference.update(patch, option=db.write_option(last_update_time=snap.update_time))
                escalated += 1
            except Exception as exc:
                print(f"[LifelineX escalation] skipped {snap.id}: {exc}")
    return escalated


async def run() -> None:
    global _status
    key_path = os.path.expanduser(os.getenv("FIREBASE_SERVICE_ACCOUNT", "").strip())
    if not key_path:
        _status = "off: FIREBASE_SERVICE_ACCOUNT is not set"
    else:
        try:
            from google.cloud import firestore

            db = firestore.Client.from_service_account_json(key_path)
        except Exception as exc:
            _status = f"off: could not load credentials ({type(exc).__name__})"
        else:
            _status = "starting"
    if _status.startswith("off"):
        print(f"[LifelineX escalation] {_status}")
        return

    while True:
        try:
            count = await asyncio.to_thread(sweep, db)
            _status = "on"
            if count:
                print(f"[LifelineX escalation] escalated {count} call(s)")
        except Exception as exc:
            _status = f"error: {type(exc).__name__}"
            print(f"[LifelineX escalation] sweep failed: {exc}")
        await asyncio.sleep(SWEEP_SECONDS)
