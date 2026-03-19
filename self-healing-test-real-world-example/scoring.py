from typing import Optional


def compute_engagement_score(
    clicks: int,
    impressions: int,
    boosts: int = 0,
    penalty: Optional[float] = None,
) -> float:
    if impressions == 0:
        ctr = 0.0  # If no impressions, CTR is 0 to avoid division by zero
    else:
        ctr = clicks / impressions

    boost_factor = 1.0 + (boosts / 10.0)
    score = ctr * boost_factor

    if penalty is not None:
        score -= float(penalty)

    if score < 0:
        score = 0.0
    if score > 1:
        score = 1.0

    return round(score, 4)