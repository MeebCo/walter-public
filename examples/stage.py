"""Drive Walter from Python. Standard library only.

1. Start Walter and keep its page open:  npm start
2. Run this:                             python3 examples/stage.py "Hello from my app"
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

STAGE = os.environ.get("MEEBIT_URL", "http://127.0.0.1:8799")


def act(**plan):
    request = urllib.request.Request(
        f"{STAGE}/act",
        data=json.dumps(plan).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise SystemExit(json.load(error).get("error", f"HTTP {error.code}"))
    except urllib.error.URLError:
        raise SystemExit(f'Walter is not running at {STAGE}. Start it with "npm start" and open that page.')


def say(line, move="wave"):
    """Up to 8 moves. "speak" says the line; other moves play at the same time."""
    return act(moves=[move, "speak"], line=line)


def chart(title, labels, values, line):
    """Kinds: bar, line, donut, table, flow, clear."""
    return act(
        moves=["faceDesk", "speak"],
        line=line,
        visual={"kind": "bar", "title": title, "labels": labels, "values": values},
    )


if __name__ == "__main__":
    say(sys.argv[1] if len(sys.argv) > 1 else "Hello from Python!")
    time.sleep(5)
    chart("Tests passed", ["Mon", "Tue", "Wed"], [12, 18, 31], "Here are the tests that passed this week.")
