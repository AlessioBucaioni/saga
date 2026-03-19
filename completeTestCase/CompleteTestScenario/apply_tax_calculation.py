
def apply_tax_calculation(income, deductions, tax_brackets):
    """Calculate taxes based on progressive tax brackets"""
    taxable_income = income - deductions
    
    total_tax = 0
    remaining_income = taxable_income
    
    bracket_limits = sorted(tax_brackets.keys())
    
    for i in range(len(bracket_limits)):
        bracket_limit = bracket_limits[i]
        tax_rate = tax_brackets[bracket_limit]
        
        if remaining_income <= 0:
            break
        
        if i < len(bracket_limits) - 1:
            next_limit = bracket_limits[i + 1]
            taxable_in_bracket = min(remaining_income, next_limit - bracket_limit)
        else:
            taxable_in_bracket = remaining_income
        
        total_tax += taxable_in_bracket * tax_rate
        remaining_income -= taxable_in_bracket
    
    return {
        'taxable_income': taxable_income,
        'total_tax': total_tax,
        'effective_rate': (total_tax / income) * 100
    }
    