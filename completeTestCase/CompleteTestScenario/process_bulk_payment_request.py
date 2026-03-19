
from decrypt_sensitive_data import decrypt_sensitive_data
from parse_nested_json_field import parse_nested_json_field
from calculate_transaction_fee import calculate_transaction_fee

def process_bulk_payment_request(payment_data, encryption_key_id, encryption_keys):
    """Process bulk payment request with encryption - Chain 2"""
    decrypted_data = decrypt_sensitive_data(payment_data, encryption_key_id, encryption_keys=encryption_keys)
    payment_details = parse_nested_json_field(decrypted_data, [])
    beneficiaries = parse_nested_json_field(payment_details, ['recipients', 'primary', 'accounts'])
    total_amount = sum([b['amount'] for b in beneficiaries])
    fee_info = calculate_transaction_fee(total_amount, 2.5)
    return fee_info