def calculate_customer_churn_analysis():
    
    customer_data = [
        {'id': 1, 'subscription_end': '2024-06-15', 'plan': 'premium'},
        {'id': 2, 'subscription_end': None, 'plan': 'basic'},
        {'id': 3, 'subscription_end': '2024-05-30', 'plan': 'premium'},
        {'id': 4, 'subscription_end': None, 'plan': 'enterprise'},
        {'id': 5, 'subscription_end': '2024-06-10', 'plan': 'basic'}
    ]
    
    current_date = datetime(2024, 6, 1)  
    
    total_customers = len(customer_data)
    churned_customers = 0
    total_revenue_lost = 0
    
    plan_prices = {
        'basic': 29.99,
        'premium': 49.99,
        'enterprise': 99.99
    }
    
    for customer in customer_data:
        if customer['subscription_end'] is not None:
            end_date = customer['subscription_end']
            if end_date < current_date:  
                churned_customers += 1
                
                plan = customer['plan']
                monthly_price = plan_price[plan]  
                total_revenue_lost += monthly_price
    
    churn_rate = (churned_customers / total_customers) * 100
    
    statistics_report = {
        'total_customers': total_customers,
        'churned_customers': churned_customers,
        'churn_rate': round(churn_rate, 2),
        'estimated_monthly_revenue_loss': round(total_revenue_lost, 2),
        'analysis_date': current_date.strftime('%Y-%m-%d')
    }
    
    return statistics_report

