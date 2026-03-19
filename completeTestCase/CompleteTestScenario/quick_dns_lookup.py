def quick_dns_lookup(hostname, timeout=0.0001):
    """
    Simple DNS lookup with unrealistic timeout.
    Common in network diagnostics or fast-fail systems.
    """
    import socket
    
    socket.setdefaulttimeout(timeout)
    
    print(f"Looking up {hostname} with {timeout}s timeout...")
    
    result = socket.gethostbyname(hostname)  
    
    print(f"Found: {result}")
    return result

