import json

def parse_config():
    print("=== parse_config() started ===")
    raw = '{"valid": false, "value": 42'  # missing closing brace -> JSONDecodeError
    data = json.loads(raw)
    print("Parsed config:", data)