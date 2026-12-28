"""Find openly licensed iNaturalist photos for birds.json and trees.json -> data/photos.json.
Only species without saved photos are looked up. Use --all to refresh everything."""
import sys
import time
from urllib.parse import urlencode

from common import get_json, load, now_iso, save

API = "https://api.inaturalist.org/v1/taxa"
MAX_PHOTOS = {"birds.json": 3, "trees.json": 5}


def lookup(scientific, limit):
    # iNaturalist writes subspecies without "subsp."
    scientific, rank = scientific.replace(" subsp.", ""), "subspecies" if "subsp." in scientific else "species"
    hits = get_json(f"{API}?{urlencode({'q': scientific, 'rank': rank, 'per_page': 10})}")["results"]
    exact = [t for t in hits if t["name"].lower() == scientific.lower()]
    # A renamed species still matches on its old name; accept that only when it is unambiguous.
    taxon = exact[0] if exact else next((t for t in hits if (t.get("matched_term") or "").lower() == scientific.lower()), None)
    if not taxon:
        return None
    time.sleep(1)
    full = get_json(f"{API}/{taxon['id']}")["results"][0]
    photos = [x["photo"] for x in full.get("taxon_photos", [])]
    photos = [p for p in photos if p.get("license_code") and p.get("medium_url")][:limit]
    return {"taxon": full["name"], "photos": [
        {"url": p["medium_url"].replace("/medium.", "/large."), "thumb": p["medium_url"].replace("/medium.", "/small."),
         "credit": p["attribution"]} for p in photos]}


def main():
    saved = {} if "--all" in sys.argv else (load("photos.json") or {}).get("species", {})
    species, problems = {}, 0
    for file, limit in MAX_PHOTOS.items():
        for item in load(file, []):
            sci = item["scientific"]
            if saved.get(sci, {}).get("photos"):
                species[sci] = saved[sci]
                continue
            try:
                found = lookup(sci, limit)
            except Exception as e:
                print(f"  {sci}: {type(e).__name__}: {e}")
                found = None
            time.sleep(1)          # stay near iNaturalist's requested 60 requests a minute
            if not found or not found["photos"]:
                problems += 1
                print(f"  NO PHOTO {item['name']} ({sci})")
                continue
            if found["taxon"].lower() != sci.replace(" subsp.", "").lower():
                print(f"  note: iNaturalist now calls {sci} {found['taxon']}")
            species[sci] = found
    if species != (load("photos.json") or {}).get("species"):
        save("photos.json", {"generated": now_iso(), "species": species})
    print(f"photos for {len(species)} species, {problems} missing")


if __name__ == "__main__":
    main()
