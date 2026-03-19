def calculate_compound_recursive(principal, rate, years, current=0):
    """Calculate compound interest recursively (poor implementation)"""
    if current >= years:
        return principal
    return calculate_compound_recursive(principal * (1 + rate), rate, years, current + 1)
