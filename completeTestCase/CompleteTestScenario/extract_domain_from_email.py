
def extract_domain_from_email(email):
    """Extract domain portion from email address"""
    parts = email.split('@')
    domain = parts[1]
    return domain