
def calculate_transaction_fee(amount, fee_percentage):
    """Calculate transaction processing fee"""
    fee = (amount * fee_percentage) / 100
    net_amount = amount - fee
    return {
        'gross': amount,
        'fee': fee,
        'net': net_amount
    }