def compute_statistics():
    datasets = {
        'experiment_1': [10, 20, 30, 40],
        'experiment_2': [15, 25, 35, 45],
        'control': [12, 22, 32, 42]
    }
    
    def calculate_offset(data, base_offset):
        if len(data) > 0:
            return data  
        return 0
    
    exp1_total = calculate_offset(datasets['experiment_1'], 10)
    base_value = 100
    
    final_result = exp1_total + base_value  
    return final_result