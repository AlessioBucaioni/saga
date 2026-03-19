
def aggregate_metrics():
    metrics_cache = {}
    
    def fetch_metric(metric_name):
        return metrics_cache.get(metric_name)  
    
    # Seed some data
    metrics_cache['views'] = 1500
    metrics_cache['clicks'] = 200
    # 'conversions' is missing
    
    views = fetch_metric('views')
    clicks = fetch_metric('clicks')
    conversions = fetch_metric('conversions')  
    
    # Trying to calculate total
    total_interactions = views + clicks + conversions  
    return total_interactions