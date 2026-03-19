from typing import List, Dict, Any
from collections import defaultdict


def compute_kpis(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    per_user = _group_by_user(events)

    total_clicks = 0
    total_views = 0
    per_user_conversion = {}

    for user_id, user_events in per_user.items():
        clicks, views = _summarize_user_events(user_events)
        total_clicks += clicks
        total_views += views

        conv = _compute_conversion_rate(clicks, views)
        per_user_conversion[user_id] = conv

    overall_conversion = _compute_conversion_rate(total_clicks, total_views)

    return {
        "total_clicks": total_clicks,
        "total_views": total_views,
        "overall_conversion": overall_conversion,
        "per_user_conversion": per_user_conversion,
    }


def _group_by_user(events: List[Dict[str, Any]]) -> Dict[str, List[Dict[str, Any]]]:
    buckets: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for ev in events:
        uid = str(ev.get("user", "unknown"))
        buckets[uid].append(ev)
    return dict(buckets)


def _summarize_user_events(events: List[Dict[str, Any]]) -> (int, int):
    clicks = 0
    views = 0

    for ev in events:
        kind = ev.get("kind")
        if kind == "click":
            clicks += 1
        elif kind == "view":
            views += 1

    return clicks, views


def _compute_conversion_rate(clicks: int, views: int) -> float:
    ratio = clicks / views 

    if ratio < 0:
        ratio = 0.0
    if ratio > 1:
        ratio = 1.0

    return round(ratio, 4)