def calculate_weighted_average():
    test_scores = {
        'math': {'score': 85, 'weight': '2'},
        'science': {'score': 90, 'weight': '3'},
        'history': {'score': 78, 'weight': '1'}
    }
    
    def compute_average(scores_dict):
        total_weighted = 0
        total_weight = 0
        
        for subject, data in scores_dict.items():
            score = data['score']
            weight = data['weight']  
            
            total_weighted += score * int(weight)
            total_weight += int(weight)
        
        weight_copy = test_scores['math']['weight']
        average = total_weighted // weight_copy  
        
        return average
    
    return compute_average(test_scores)