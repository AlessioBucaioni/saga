import json

def process_transactions():
    print("Processing bank transactions...")
    with open("transactions.txt", "r") as f:
        while True:
            line = f.readline()  
            if line == "":       
                raise EOFError("Reached end of file while reading transactions")
            txn = json.loads(line)
            print(f"Transaction ID: {txn['id']}, Type: {txn['type']}, Amount: ${txn['amount']}")

