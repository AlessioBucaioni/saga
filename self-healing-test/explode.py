def explode():
    print("=== explode() started ===")
    x = 1 / 0  # ZeroDivisionError
    print("This line will never be printed:", x)