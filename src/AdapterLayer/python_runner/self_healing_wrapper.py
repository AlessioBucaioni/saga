import runpy
import sys
import traceback
import os

MARKER_START = "__SELF_HEALING_INPUTS_START__"
MARKER_END = "__SELF_HEALING_INPUTS_END__"

def safe_serialize(value, max_len=200):
    try:
        text = repr(value)
    except Exception:
        text = f"<unreprable {type(value).__name__}>"
    if len(text) > max_len:
        text = text[: max_len] + "...(truncated)"
    return text

def _json_escape(s: str) -> str:
    return (
        s.replace("\\", "\\\\")
        .replace('"', '\\"')
        .replace("\b", "\\b")
        .replace("\f", "\\f")
        .replace("\n", "\\n")
        .replace("\r", "\\r")
        .replace("\t", "\\t")
    )

def _json_dumps_payload(payload: dict) -> str:
    fn = payload.get("function_name", "")
    inputs = payload.get("inputs", {}) or {}

    if not isinstance(fn, str):
        fn = str(fn)

    items = []
    if isinstance(inputs, dict):
        for k, v in inputs.items():
            ks = k if isinstance(k, str) else str(k)
            vs = v if isinstance(v, str) else str(v)
            items.append(f'"{_json_escape(ks)}":"{_json_escape(vs)}"')

    return (
        "{"
        f'"function_name":"{_json_escape(fn)}",'
        f'"inputs":{{{",".join(items)}}}'
        "}"
    )


def safe_json_dumps(payload) -> str:
    try:
        import json as _json  # local import to avoid relying on top-level binding

        dumps = getattr(_json, "dumps", None)
        if callable(dumps):
            return dumps(payload)
    except Exception:
        pass

    return _json_dumps_payload(payload)


def main():
    if len(sys.argv) < 2:
        print("Usage: self_healing_wrapper.py <script>", file=sys.stderr)
        sys.exit(1)

    script_path = sys.argv[1]

    script_dir = os.path.dirname(os.path.abspath(script_path))
    if script_dir not in sys.path:
        sys.path.insert(0, script_dir)

    capture = os.getenv("SELF_HEALING_CAPTURE_INPUTS", "1") != "0"
    try:
        runpy.run_path(script_path, run_name="__main__")
    except Exception as e:
        # find last frame in the traceback (crashing frame)
        tb = e.__traceback__
        while tb.tb_next is not None:
            tb = tb.tb_next

        frame = tb.tb_frame
        code = frame.f_code

        argcount = code.co_argcount
        argnames = list(code.co_varnames[:argcount])

        inputs = {}
        for name in argnames:
            if name in frame.f_locals:
                inputs[name] = safe_serialize(frame.f_locals[name])
            else:
                inputs[name] = "<missing>"

        payload = {
            "function_name": code.co_name,
            "inputs": inputs,
        }

        # Print a clearly delimited JSON block to stderr
        if capture:
            print(MARKER_START, file=sys.stderr)
            print(safe_json_dumps(payload), file=sys.stderr)
            print(MARKER_END, file=sys.stderr)

        # Re-print normal traceback afterwards so your current parser still works
        traceback.print_exception(type(e), e, e.__traceback__)

        # non-zero exit for the plugin
        sys.exit(1)

if __name__ == "__main__":
    main()
