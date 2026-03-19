def safe_divide(a: float, b: float) -> float:
    print(f"=== safe_divide({a}, {b}) ===")
    return a / b  # will crash if b == 0