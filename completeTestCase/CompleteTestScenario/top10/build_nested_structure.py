def build_nested_structure():
    """TypeError: Can't convert 'dict' object to str implicitly"""
    user_profile = {
        'name': 'Alice',
        'age': '25',  
        'preferences': {'theme': 'dark', 'language': 'en'}
    }
    
    def serialize_data(data, depth=0):
        result = ""
        for key, value in data.items():
            indent = "  " * depth
            if depth == 0:
                result = result + indent + key + ": " + value + "\n"
            else:
                result = result + indent + key + ": " + str(value) + "\n"
        return result
    
    formatted = serialize_data(user_profile)
    return formatted