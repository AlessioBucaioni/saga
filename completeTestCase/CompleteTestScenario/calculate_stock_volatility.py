def calculate_stock_volatility():
    """
    Calculate volatility (standard deviation of returns) for a stock portfolio.
    Realistically used in financial analysis systems.
    """
    
    import quantlib as ql  
    
    portfolio_returns = [1.2, -0.5, 2.3, -1.8, 0.9, 1.5, -0.3, 1.1]
    
    mean_return = sum(portfolio_returns) / len(portfolio_returns)
    
    squared_diffs = [(r - mean_return) ** 2 for r in portfolio_returns]
    variance = sum(squared_diffs) / len(squared_diffs)
    
    volatility = variance ** 0.5
    
    formatted_volatility = volatility.format("%.2f%%")  
    
    return {
        'mean_return': mean_return,
        'volatility': formatted_volatility,
        'risk_level': 'High' if volatility > 1.5 else 'Medium'
    }
