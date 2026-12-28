"""Copy the naturalist notes (private/phenology.json) and calendar colors (private/event_colors.json) to the frame.
They are never published. Needs the frame connected with adb. Run again after editing either file."""
import json
import re
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

PORT = 8771
WAIT_SECONDS = 60
HOME_BUTTON = ("48", "62")              # tapping Home while on Home makes the page look for notes
PRIVATE = Path(__file__).resolve().parent.parent / "private"
NOTES, COLORS = PRIVATE / "phenology.json", PRIVATE / "event_colors.json"
done = threading.Event()


def clean(notes):
    """Drop scan marks. A note that cannot be read is left out, so the page shows the day before."""
    out = {}
    for day, text in notes.items():
        if "obscured by glare" in text:
            text = re.sub(r"\s*\[partially obscured by glare\]", "", text)
            whole = [s for s in re.split(r"(?<=\.)\s+(?=[A-Z\[])", text) if not s.endswith("...")]
            text = " ".join(whole) if whole else text[:-3] + "." if text.count("...") == 1 else ""
            text = re.sub(r"[\[\]]", "", text)
        if text:
            out[day] = text
    return out


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(FILES.get(self.path, b"{}"))
        if self.path == "/colors.json":      # the page asks for this one last
            done.set()

    def log_message(self, *args):
        pass


def adb(*args):
    device = sys.argv[1:2]
    return subprocess.run(["adb", *(["-s", device[0]] if device else []), *args], check=True, capture_output=True, text=True)


if __name__ == "__main__":
    notes = clean(json.loads(NOTES.read_text(encoding="utf-8")))
    colors = json.loads(COLORS.read_text(encoding="utf-8")) if COLORS.exists() else []
    FILES = {"/notes.json": json.dumps(notes, ensure_ascii=False).encode(), "/colors.json": json.dumps(colors).encode()}
    server = HTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    adb("reverse", f"tcp:{PORT}", f"tcp:{PORT}")
    try:
        for _ in range(3):
            adb("shell", "input", "tap", *HOME_BUTTON)
            if done.wait(WAIT_SECONDS / 3):
                break
    finally:
        adb("reverse", "--remove", f"tcp:{PORT}")
    print(f"Sent {len(notes)} notes and {len(colors)} colors to the frame" if done.is_set() else "The frame did not ask for the notes. Is the dashboard showing?")
    sys.exit(0 if done.is_set() else 1)
