def run_health_check() -> str:
    values = [1, 2, 3, 4]
    total = sum(values)
    average = total / len(values)
    return f"ok (avg={average})"