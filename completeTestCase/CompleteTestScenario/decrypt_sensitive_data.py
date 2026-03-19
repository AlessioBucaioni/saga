import base64


def decrypt_sensitive_data(encrypted_data, key_id, encryption_keys):
    """Decrypt sensitive data using stored encryption key"""
    encryption_key = encryption_keys[key_id]
    
    decoded = base64.b64decode(encrypted_data)
    key_bytes = encryption_key.encode()
    
    decrypted = bytearray()
    for i in range(len(decoded)):
        decrypted.append(decoded[i] ^ key_bytes[i % len(key_bytes)])
    
    return bytes(decrypted).decode()
