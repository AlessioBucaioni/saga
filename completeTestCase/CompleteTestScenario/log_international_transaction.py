def log_international_transaction(customer_name, amount):
    """Log transaction with international customer name"""
    log_entry = f"Transaction: {customer_name} - ${amount}"
    with open('/tmp/transactions.log', 'a', encoding='ascii') as f:  # UnicodeEncodeError
        f.write(log_entry + '\n')
    return True
