from typing import List, Dict, Any


def normalize_batch(batch: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    normalized: List[Dict[str, Any]] = []

    for ev in batch:
        user_id = str(ev.get("userId", "unknown"))
        event_type = str(ev.get("eventType", "other"))
        org_id = str(ev.get("orgId", "unknown"))
        ts = str(ev.get("timestamp", ""))

        normalized.append(
            {
                "org": org_id,
                "user": user_id,
                "kind": event_type,
                "timestamp": ts,
            }
        )

    return normalized