
def parse_nested_json_field(json_data, field_path):
    """Navigate and extract deeply nested JSON field"""
    current = json_data
    
    for field in field_path:
        current = current[field]
    
    return current