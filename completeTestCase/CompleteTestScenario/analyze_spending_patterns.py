from parse_xml_config import parse_xml_config
from parse_transaction_csv import parse_transaction_csv 
from check_rate_limit import check_rate_limit
from calculate_monthly_statistics import calculate_monthly_statistics

def analyze_spending_patterns(user_id, analysis_config, api_rate_limits):
    """Analyze user spending patterns with complex processing - Chain 3"""
    check_rate_limit(user_id, 100, 3600, api_rate_limits=api_rate_limits)
    
    config = parse_xml_config(analysis_config)
    
    filepath = config['data_source']
    transactions = parse_transaction_csv(filepath)
    
    month = int(config['target_month'])
    monthly_stats = calculate_monthly_statistics(transactions, month)
    
    return monthly_stats
