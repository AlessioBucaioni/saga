from explode import explode
from divide import safe_divide
from parse_json import parse_config
from success import success


def run_zero_division():
    # Crashes inside explode.py
    explode()


def run_division_by_zero():
    # Crashes inside divide.py
    safe_divide(10, 0)


def run_bad_json():
    # Crashes inside parse_json.py
    parse_config()

def run_success():
    # never crashes
    success()


if __name__ == "__main__":
    print("=== Self-healing test main ===")

    # Pick one of these to test different errors:
    #
    # 1) ZeroDivisionError in explode.py
    run_zero_division()
    #
    # 2) ZeroDivisionError in divide.py
    run_division_by_zero()
    #
    # 3) JSONDecodeError in parse_json.py
    # run_bad_json()

    # Pick follwing to test success path:
    # run_success()

