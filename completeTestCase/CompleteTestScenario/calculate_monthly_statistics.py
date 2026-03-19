

def calculate_monthly_statistics(transactions, month_index):
    """Calculate statistical metrics for specific month"""
    monthly_transactions = [t for t in transactions if int(t['timestamp'].split('-')[1]) == month_index]
    
    amounts = [t['amount'] for t in monthly_transactions]
    
    total = sum(amounts)
    average = total / len(amounts)
    maximum = max(amounts)
    minimum = min(amounts)
    
    return {
        'total': total,
        'average': average,
        'max': maximum,
        'min': minimum,
        'count': len(amounts)
    }
