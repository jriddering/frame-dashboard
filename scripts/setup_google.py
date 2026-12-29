"""Sign in to Google in your browser and give the frame a key. It can read and change your Google Tasks and read your calendar's events, and nothing else.
The key is never shown or saved on this computer. Needs the client file from Google (see README) and the frame connected with adb.
Run it again any time to replace the key."""
import base64
import hashlib
import json
import secrets
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from setup_calendar_key import find_frame, run

SCOPES = ("https://www.googleapis.com/auth/tasks", "https://www.googleapis.com/auth/calendar.events.readonly")
PORT = 8772                             # js/google.js asks for the key here
SIGN_IN_SECONDS = 300
FRAME_SECONDS = 45
HOME_BUTTON = ("48", "62")              # tapping Home while on Home makes the page look for the key


def client():
    """The newest desktop client file in Downloads, or the one named on the command line."""
    files = [Path(sys.argv[1])] if len(sys.argv) > 1 else sorted((Path.home() / "Downloads").glob("client_secret*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    for f in files:
        try:
            found = json.loads(f.read_text(encoding="utf-8")).get("installed")
        except (OSError, ValueError):
            continue
        if found:
            print(f"Using {f.name}")
            return found
    sys.exit("No Desktop app client file was found in Downloads. Nothing was changed.")


def ask(url, data=None, token=None):
    body = urllib.parse.urlencode(data).encode() if data else None
    req = urllib.request.Request(url, body, {"Authorization": f"Bearer {token}"} if token else {})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            error = json.load(e).get("error")
        except ValueError:
            error = None
        return {"failed": (error.get("message") if isinstance(error, dict) else error) or f"error {e.code}"}
    except OSError:
        return {"failed": "no connection"}


def sign_in(app):
    verifier, state, answer = secrets.token_urlsafe(64), secrets.token_urlsafe(16), {}

    class Back(BaseHTTPRequestHandler):
        def do_GET(self):
            q = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).items()}
            ok = q.get("state") == state
            self.send_response(200 if ok else 404)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            if ok:
                answer.update(q)
                self.wfile.write(b"You can close this tab and go back to the terminal.")

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Back)
    server.timeout = 1
    here = f"http://127.0.0.1:{server.server_port}"
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
        "client_id": app["client_id"], "redirect_uri": here, "response_type": "code", "scope": " ".join(SCOPES), "state": state,
        "code_challenge": challenge, "code_challenge_method": "S256", "access_type": "offline", "prompt": "consent"})
    print("Opening Google in your browser. Sign in with the account your phone uses.\nIf Google shows a checkbox for tasks and one for your calendar, check both.")
    webbrowser.open(url)
    end = time.time() + SIGN_IN_SECONDS
    while not answer and time.time() < end:
        server.handle_request()
    server.server_close()
    if "code" not in answer:
        sys.exit("The sign-in was not finished. Nothing was changed.")
    key = {k: app[k] for k in ("client_id", "client_secret") if k in app}
    got = ask("https://oauth2.googleapis.com/token", {**key, "code": answer["code"], "code_verifier": verifier, "grant_type": "authorization_code", "redirect_uri": here})
    if "refresh_token" not in got:
        sys.exit(f"Google did not give a key ({got.get('failed', 'none sent')}). Nothing was changed.")
    if set(SCOPES) - set(got.get("scope", "").split()):
        sys.exit("Tasks and calendar were not both allowed. Nothing was changed. Run this again and check both boxes.")
    lists = ask("https://tasks.googleapis.com/tasks/v1/users/@me/lists", token=got["access_token"])
    if "failed" in lists:
        sys.exit(f"Signed in, but Google Tasks did not answer: {lists['failed']}\nNothing was changed.")
    events = ask("https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1", token=got["access_token"])
    if "failed" in events:
        sys.exit(f"Signed in, but Google Calendar did not answer: {events['failed']}\nNothing was changed.")
    print(f"Signed in. Found your calendar and {len(lists.get('items', []))} to-do list(s)")
    return {**key, "refresh_token": got["refresh_token"]}


def send(key, frame):
    saved = threading.Event()

    class Give(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "https://jriddering.github.io")
            self.end_headers()
            self.wfile.write(json.dumps(key).encode() if self.path == "/key.json" else b"{}")
            if self.path == "/saved":
                saved.set()

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", PORT), Give)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    if run("adb", "-s", frame, "reverse", f"tcp:{PORT}", f"tcp:{PORT}").returncode:
        sys.exit("Could not reach the frame. Run this again.")
    try:
        for _ in range(3):
            run("adb", "-s", frame, "shell", "input", "tap", *HOME_BUTTON)
            if saved.wait(FRAME_SECONDS / 3):
                return True
    finally:
        run("adb", "-s", frame, "reverse", "--remove", f"tcp:{PORT}")
        server.shutdown()
    return False


if __name__ == "__main__":
    app, frame = client(), find_frame()
    if not send(sign_in(app), frame):
        sys.exit("The frame did not take the key. Put the dashboard on Home and run this again.")
    print("The frame is connected to your calendar and to-do list. You can delete the client file from Downloads.")
