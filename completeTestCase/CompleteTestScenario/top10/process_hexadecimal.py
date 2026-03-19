def process_hexadecimal():
    """ValueError: invalid literal for int() with base 16: 'GHI'"""
    
    hex_codes = ['A3', 'FF', '2B', 'GHI', '00']  
    
    decimal_values = []
    
    for code in hex_codes:
        decimal = int(code, 16)  
        decimal_values.append(decimal)
    
    return decimal_values