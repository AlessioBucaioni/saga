
from overflow_func import trigger_overflow

def main() -> None:
    result = trigger_overflow(10000000000)
    print("Result:", result)

if __name__ == "__main__":
    main()
