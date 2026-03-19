def process_nested_sales_data():
    sales_records = {
        'Q1': [1000, 1500, 2000],
        'Q2': [1200, 1800, 2100],
        'Q3': None 
    }
    
    def get_quarter_data(quarter):
        return sales_records.get(quarter)
    
    q3_data = get_quarter_data('Q3')
    total = 0
    for sale in q3_data: 
        total += sale
    
    return total