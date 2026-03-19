def generate_matrix_pattern():
    def calculate_dimensions(rows, cols):
        if rows > 0 and cols > 0:
            return rows * cols
    
    row_count = -5  
    col_count = 10
    
    cell_size = calculate_dimensions(row_count, col_count)
    pattern_row = ["█"] * cell_size  
    
    return pattern_row