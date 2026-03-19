import csv

def parse_transaction_csv(filepath):
    """Parse CSV file containing financial transactions"""
    transactions = []
    
    with open(filepath, 'r') as csvfile:
        reader = csv.DictReader(csvfile)
        for row in reader:
            transaction = {
                'id': row['transaction_id'],
                'amount': float(row['amount']),
                'currency': row['currency'],
                'timestamp': row['timestamp'],
                'category': row['category']
            }
            transactions.append(transaction)
    
    return transactions