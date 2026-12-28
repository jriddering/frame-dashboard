"""An NWS office's Area Forecast Discussion, turned from teletype text into titled sections."""
import re

from common import get_json

URL = "https://api.weather.gov/products/types/AFD/locations/{office}/latest"
STATES = {"MT": "Montana", "ID": "Idaho", "WA": "Washington", "OR": "Oregon", "WY": "Wyoming"}


def tidy(lines):
    text = re.sub(r"\s+", " ", " ".join(lines)).strip()
    return re.sub(r"(\w)- (?!to\b|and\b|or\b)(?=\w)", r"\1-", text)      # "mid- level", split by the line width


def blocks(text):
    """Paragraphs ("p"), bullets ("li") and capital-letter headings ("h")."""
    out = []
    for para in re.split(r"\n\s*\n", text):
        parts = []
        for line in para.splitlines():
            bullet, state = re.match(r"\s*[-*]\s+(.*)", line), re.match(r"(MT|ID|WA|OR|WY)\.\.\.(.*)", line)
            if bullet:
                parts.append(["li", [bullet[1]]])
            elif state:
                parts.append(["p", [STATES[state[1]] + ": " + state[2]]])
            elif line.strip():
                if not parts:
                    parts.append(["p", []])
                parts[-1][1].append(line)
        for kind, lines in parts:
            t = tidy(lines)
            if kind == "p" and re.fullmatch(r"[A-Z][A-Z /&,'-]{3,60}:?", t):
                kind, t = "h", t.rstrip(":").capitalize()
            if t:
                out.append([kind, t])
    return out


def name(title):
    """"SHORT TERM /TONIGHT THROUGH TUESDAY/" -> "Short term, tonight through Tuesday"."""
    t = re.sub(r"\s*[/(]([^/()]{8,})[/)]\s*$", r", \1", title.strip()).capitalize()
    t = re.sub(r"\b\d\dz\b", lambda z: z[0].upper(), t)
    return re.sub(r"\b(mon|tues|wednes|thurs|fri|satur|sun)day\b", lambda d: d[0].capitalize(), t)


def parse(text):
    body = re.split(r"^\$\$", text.replace("\r", ""), flags=re.M)[0]
    found = list(re.finditer(r"^\.([A-Z][^.\n]*)\.\.\.", body, flags=re.M))
    out = []
    for i, m in enumerate(found):
        part = body[m.end():found[i + 1].start() if i + 1 < len(found) else len(body)]
        part = re.sub(r"^&&\s*$", "", part, flags=re.M)
        title = "Watches, warnings and advisories" if "WARNINGS" in m[1] else name(m[1])
        rows = blocks(part)
        if rows and not title.startswith("Preliminary point"):      # a table of codes, unreadable as text
            out.append({"title": title, "rows": rows})
    return out


def latest(previous, office="MSO"):
    """The newest discussion, or the previous one if it cannot be read."""
    try:
        p = get_json(URL.format(office=office))
        sections = parse(p["productText"])
        if sections:
            return {"issued": p["issuanceTime"], "sections": sections}
        print(f"  {office} discussion had no sections")
    except Exception as e:
        print(f"  {office} discussion not available ({type(e).__name__})")
    return previous
