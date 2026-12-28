"""Make a new calendar key, save it as the CALENDAR_KEY secret on GitHub, and give it to the frame.
The key is never shown or saved on this computer. Needs gh signed in and the frame connected with adb.
Run it again any time to replace the key."""
import secrets
import subprocess
import sys

REPO = "jriddering/frame-dashboard"
PAGE = "https://jriddering.github.io/frame-dashboard/"


def run(*args, **kw):
    try:
        return subprocess.run(args, capture_output=True, text=True, **kw)
    except FileNotFoundError:
        sys.exit(f"Could not find {args[0]} on this computer. Nothing was changed.")


def main():
    if run("gh", "api", "user", "--jq", ".login").stdout.strip() != REPO.split("/")[0]:
        sys.exit("GitHub is not signed in as jriddering. Nothing was changed.")
    lines = run("adb", "devices").stdout.splitlines()[1:]
    frames = [x.split()[0] for x in lines if x.strip().endswith("device")]
    frames = [f for f in frames if "OK" in run("adb", "-s", f, "shell", "pm path de.ozerov.fully >/dev/null && echo OK").stdout]
    if not frames:
        sys.exit("The frame is not connected. Nothing was changed.")
    key = secrets.token_urlsafe(32)
    if run("gh", "secret", "set", "CALENDAR_KEY", "-R", REPO, input=key).returncode:
        sys.exit("GitHub did not accept the key. The frame was not changed.")
    print("Key saved to GitHub")
    # "?setup" makes this a new address, so the page really reloads and reads the key.
    sent = run("adb", "-s", frames[0], "shell", "am start -n de.ozerov.fully/.MainActivity -a android.intent.action.VIEW "
               f"-d '{PAGE}?setup={secrets.token_hex(4)}#k={key}'")
    if sent.returncode or "Error" in sent.stdout + sent.stderr:
        sys.exit("The frame did not take the key. Run this again.")
    print("Key sent to the frame")
    ok = run("gh", "workflow", "run", "update.yml", "-R", REPO).returncode == 0
    print("Calendar update started. It takes about two minutes." if ok else "The calendar will update within the hour.")


if __name__ == "__main__":
    main()
