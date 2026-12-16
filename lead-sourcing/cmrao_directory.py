#!/usr/bin/env python3
"""
CMRAO condo management provider list (V3 condo management companies).

Run this on your own Mac, not a cloud server: CMRAO blocks datacenter traffic.
It reads ONLY the public directory list for each target region (one request per
region, 5 seconds apart) and saves company names + region. It does NOT open
detail records in bulk, and it stops at the first refusal (403/405/429): CMRAO's
bot protection must never be worked around. Get emails/phones by opening the
directory record by hand, or ask Claude to read a few at human pace.

  python3 cmrao_directory.py              # all target regions
  python3 cmrao_directory.py --list-regions

Output: cmrao_condo_managers_<date>.csv (Lead Tracker-friendly, with Source for CASL).
"""
import argparse, csv, re, sys, time
from datetime import date
from html import unescape
import requests

API = "https://www.cmrao.ca/wp-json/api/management"
HEADERS = {"User-Agent": "research-script/1.0"}
# Region names we target (matched against the directory's own region list).
TARGET = re.compile(r"toronto|peel|york|simcoe|barrie|muskoka|halton|durham", re.I)
BIG = re.compile(r"firstservice|wilson blanchard|del property|crossbridge|brookfield|bgo|icon|maple ridge", re.I)


def get(url, **params):
    r = requests.get(url, params=params, headers=HEADERS, timeout=30)
    if r.status_code in (401, 403, 405, 429):
        sys.exit(f"CMRAO refused the request ({r.status_code}). Stop here: open the directory in a browser instead.")
    r.raise_for_status()
    return r.text


def rows(html):
    out = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S | re.I):
        cells = [unescape(re.sub(r"<[^>]+>", " ", c)).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)]
        link = re.search(r'href=["\']([^"\']+)["\']', tr)
        if cells and cells[0]:
            out.append((cells, link.group(1) if link else ""))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--regions", nargs="*", help="regionId values; default = all target regions")
    ap.add_argument("--list-regions", action="store_true")
    a = ap.parse_args()
    page = get("https://www.cmrao.ca/en/consumers/find-a-condo-manager/")
    regions = dict(re.findall(r'<option[^>]*value=["\'](\d+)["\'][^>]*>([^<]+)</option>', page))
    if a.list_regions or not regions:
        for k, v in regions.items():
            print(k, unescape(v).strip())
        if not regions:
            print("Could not read the region list; pass --regions <id> ... from the website's dropdown.")
        return
    ids = a.regions or [k for k, v in regions.items() if TARGET.search(v)]
    seen, out = set(), []
    for rid in ids:
        time.sleep(5)
        found = rows(get(API, regionId=rid))
        print(f"{unescape(regions.get(rid, rid)):30} {len(found)} providers")
        for cells, link in found:
            name = re.sub(r"\s+", " ", cells[0])
            if name.lower() in seen or re.search(r"revoked|suspended|expired", " ".join(cells), re.I):
                continue
            seen.add(name.lower())
            out.append({"Account name": name, "Region": unescape(regions.get(rid, rid)),
                        "Status": next((c for c in cells[1:] if re.search(r"licen|active", c, re.I)), ""),
                        "Directory record": link, "Vertical": "V3 Condo management",
                        "Notes": "Large firm: lower priority" if BIG.search(name) else "",
                        "Source": "CMRAO licensed condo management provider directory",
                        "Source URL": "https://www.cmrao.ca/", "Captured on": date.today().isoformat()})
    fn = f"cmrao_condo_managers_{date.today().isoformat()}.csv"
    with open(fn, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0]) if out else ["Account name"])
        w.writeheader(); w.writerows(out)
    print(f"Saved {len(out)} providers to {fn}")


if __name__ == "__main__":
    main()
