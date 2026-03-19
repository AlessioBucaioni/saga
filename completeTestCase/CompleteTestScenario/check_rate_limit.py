from datetime import datetime, timedelta

def check_rate_limit(user_id, max_requests, time_window_seconds, api_rate_limits):
    """Check if user has exceeded API rate limit"""
    current_time = datetime.now()
    cutoff_time = current_time - timedelta(seconds=time_window_seconds)
    
    user_requests = api_rate_limits[user_id]
    recent_requests = [req for req in user_requests if req > cutoff_time]
    
    api_rate_limits[user_id] = recent_requests
    
    if len(recent_requests) >= max_requests:
        raise Exception("Rate limit exceeded")
    
    api_rate_limits[user_id].append(current_time)
    return True