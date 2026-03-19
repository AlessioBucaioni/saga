def apply_pricing_strategy():
    pricing_rules = {
        'standard': 1.0,
        'premium': 1.5,
        'discount': 0.8
    }
    
    base_price = 100
    
    multiplier = pricing_rules.get('premium', 1.0)

    adjusted_price = pricing_rules(base_price)  
    return adjusted_price