"""
    Should have these errors
    # Top 10 runtime errors
    1. `NameError` 
    2. `EOFError` 
    3. `ValueError: invalid literal for func() with base #: ''`
    4. `TypeError: '' object is not iterable`
    5. `TypeError: '' object is not callable`
    6. `TypeError: can't multiply sequence by non-int of type ''`
    7. `TypeError: unsupported operand type(s) for +: '' and ''` 
    8. `IndexError: string index out of range`  
    9. `TypeError: Can't convert '' object to str implicitly` 
    10. `TypeError: unsupported operand type(s) for //: '' and ''` 
"""
from calculate_customer_churn_analysis import calculate_customer_churn_analysis
from process_transactions import process_transactions
from process_hexadecimal import process_hexadecimal
from process_nested_sales_data import process_nested_sales_data
from apply_pricing_strategy import apply_pricing_strategy
from generate_matrix_pattern import generate_matrix_pattern
from aggregate_metrics import aggregate_metrics
from extract_file_extension import extract_file_extension
from build_nested_structure import build_nested_structure
from calculate_weighted_average import calculate_weighted_average
def main():  
    #  NameError
    calculate_customer_churn_analysis()
    
    # EOFError
    process_transactions()
    
    # """ValueError: invalid literal for float() with base 10: '25.5C'"""
    process_hexadecimal()
    
    # """TypeError: 'NoneType' object is not iterable"""
    process_nested_sales_data()
    
    # """TypeError: 'dict' object is not callable"""
    apply_pricing_strategy()
    
    #  """TypeError: can't multiply sequence by non-int of type 'NoneType'"""
    generate_matrix_pattern()
    
    # """TypeError: unsupported operand type(s) for +: 'int' and 'NoneType'"""
    aggregate_metrics()
    
    
    # """IndexError: string index out of range"""
    extract_file_extension()
    
    
    #"""TypeError: Can't convert 'dict' object to str implicitly"""
    build_nested_structure()
    
    # """TypeError: unsupported operand type(s) for //: 'float' and 'str'"""
    calculate_weighted_average()
if __name__ == "__main__":
    main()