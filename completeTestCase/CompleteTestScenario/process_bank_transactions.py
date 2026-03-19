def process_bank_transactions(transactions_batch):
    
    transaction_iter = iter(transactions_batch)
    
    processed_count = 0
    total_deposits = 0
    total_withdrawals = 0
    chunk_size = 5 
    
    results = []
    
    while True:
        chunk = []
        
        
        for _ in range(chunk_size):
            transaction = next(transaction_iter)  
            chunk.append(transaction)
        
        for trans in chunk:
            processed_count += 1
            if trans['type'] == 'deposit':
                total_deposits += trans['amount']
            elif trans['type'] == 'withdrawal':
                total_withdrawals += trans['amount']
        
        results.append({
            'chunk_size': len(chunk),
            'processed': processed_count
        })
        
    
    return {
        'total_processed': processed_count,
        'total_deposits': total_deposits,
        'total_withdrawals': total_withdrawals,
        'chunks_processed': len(results)
    }