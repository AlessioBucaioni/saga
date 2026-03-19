from session_stats import build_session_summary
from scoring import compute_engagement_score
from normalizer import normalize_tags
from health import run_health_check


def run_session_scenario():
    print("=== session summary ===")

    events = []
    summary = build_session_summary(events)
    print("Session summary:", summary)


def run_scoring_scenario():
    print("=== engagement scoring ===")

    clicks = 12
    impressions = clicks - 12
    boosts = 3
    score = compute_engagement_score(clicks, impressions, boosts)
    print("Engagement score:", score)


def run_normalizer_scenario():
    print("=== tag normalizer ===")

    payload = {
        "labels": ["Important", "Product Launch", "  Internal  "]
    }
    normalized = normalize_tags(payload)
    print("Normalized tags:", normalized)


def run_success_scenario():
    result = run_health_check()
    print("Health check:", result)


if __name__ == "__main__":

    # run_session_scenario()
    run_scoring_scenario()
    # run_normalizer_scenario()
    # run_success_scenario()