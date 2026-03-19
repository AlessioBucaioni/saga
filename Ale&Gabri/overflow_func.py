import math

def trigger_overflow(x: float) -> float:
    # math.exp(x) can cause an OverflowError for very large positive x.
    # For double-precision floats, this typically occurs for x values around 709.78.
    # If x is too large, the mathematical result tends towards infinity.
    if x > 709: # Using 709 as a safe threshold to prevent overflow
        return float('inf')
    return math.exp(x)