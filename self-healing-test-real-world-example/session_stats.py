from datetime import datetime, timedelta
from typing import List, Dict, Any


def build_session_summary(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    start_ts = events[0]["timestamp"]
    end_ts = events[-1]["timestamp"]

    duration = (end_ts - start_ts).total_seconds()

    return {
        "count": len(events),
        "start": start_ts,
        "end": end_ts,
        "duration_seconds": duration,
    }
