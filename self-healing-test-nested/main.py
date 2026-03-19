from orchestrator import orchestrate_daily_run


def run_full_pipeline():
    raw_payloads = [
        {"orgId": "org-1", "timestamp": "2025-11-30T10:01:00Z", "userId": "u1", "eventType": "view"},
        {"orgId": "org-1", "timestamp": "2025-11-30T10:02:00Z", "userId": "u1", "eventType": "click"},
        {"orgId": "org-1", "timestamp": "2025-11-30T10:05:00Z", "userId": "u2", "eventType": "view"},
        {"orgId": "org-2", "timestamp": "2025-11-30T10:10:00Z", "userId": "x1", "eventType": "click"},
        {"orgId": "org-2", "timestamp": "2025-11-30T10:12:00Z", "userId": "x1", "eventType": "click"},
    ]

    report = orchestrate_daily_run(raw_payloads)
    print("=== Final daily report ===")
    for org_id, org_report in report.items():
        print(f"[{org_id}] -> {org_report}")


if __name__ == "__main__":
    run_full_pipeline()