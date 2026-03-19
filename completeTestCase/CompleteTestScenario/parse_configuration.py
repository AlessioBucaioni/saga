def parse_configuration():
    config_data = {
        'enabled_features': ['feature_a', 'feature_b', 'feature_c'],
        'disabled_features': False,  
        'experimental': []
    }
    
    def validate_features(config):
        all_features = []
        
        # Collect all feature lists
        for feature_type in ['enabled_features', 'disabled_features', 'experimental']:
            features = config[feature_type]
            for feature in features:  
                all_features.append(feature)
        
        return all_features
    
    return validate_features(config_data)