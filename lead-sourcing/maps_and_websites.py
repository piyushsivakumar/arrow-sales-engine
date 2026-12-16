"""
Google Maps + company website lead finder for Arrow Janitorial Services.  (v6.4, 2026-12-11)

What it does, in plain words:
  Step 1 (Google Maps). For each search phrase x each city, asks the Google
          Places API for matching businesses (name, website, phone, rating,
          reviews). Phrases are grouped into SEGMENTS (see below) so you can
          run one kind of buyer at a time.
  Step 2 (Websites). Opens each company's own website (home page plus up to
          4 contact / about / team pages, slowly) and keeps PUBLISHED business
          emails, phone numbers, any "X properties" claim, and the exact page
          each email came from. That page URL is our CASL proof. If a page says
          "no solicitation" (or similar) the lead is flagged and not emailed.
  Step 3 (Score + dedupe). Gives Units / Zone / Contact points with the Lead
          Tracker rubric, drops companies already in the Lead Tracker or on the
          Do Not Contact list, and writes two CSVs:
            leads_for_tracker_<date>.csv   columns in Lead Tracker order, ready to paste
            referral_partners_<date>.csv   (only if the referral segment ran)
          Nothing is ever emailed or messaged.

Targeting follows the Drive doc "Current Targeting Decisions" (v1, 2026-12-09).
Segments (pick with --segments; default = str midterm residential condo):
  str, midterm, cottage  -> V1 STR/MTR managers (cottage country runs V1 only)
  residential            -> V2 Residential rental property managers (50 to 500 doors)
  condo                  -> V3 Condo management companies
  builders               -> reserve vertical (only if a vertical is swapped)
  commercial, referral   -> outside current focus / Referral Partners tab
Areas: 6 GTA hot spots densest first (Downtown Toronto, North York, Mississauga
City Centre, Scarborough, Vaughan, Markham/Richmond Hill) and 3 cottage areas
(Blue Mountains/Collingwood, Muskoka, Lake Simcoe).

Cost guard (important):
  The fields we need (website, phone) put each Maps search in Google's
  "Text Search Enterprise" price group: about 1,000 free searches a month,
  then it costs money. This script counts every search in places_usage.csv
  and stops before going over --monthly-budget (default 900).
  Default run = 1 page (20 results) per phrase per city, so:
    4 default segments (11 phrases) x 7 GTA searches = 77 searches.

What you need (one time):
  pip3 install requests pandas
  A Google Places API key, saved in Terminal:  export GOOGLE_PLACES_API_KEY=your_key

How to run (Mac Terminal, inside this folder):
  python3 maps_and_websites.py --dry-run                         # shows how many searches, spends nothing
  python3 maps_and_websites.py                                   # all buyer segments, GTA
  python3 maps_and_websites.py --segments residential commercial # just those two
  python3 maps_and_websites.py --cities Toronto Mississauga      # just those cities
  python3 maps_and_websites.py --region cottage --segments str cottage midterm
  python3 maps_and_websites.py --exclude tracker_accounts.csv dnc.csv   # skip known companies
  python3 maps_and_websites.py --websites-only my_list.csv       # skip Maps; csv needs a 'website' column
  python3 maps_and_websites.py --enrich accounts_to_enrich.csv --dry-run   # name lookup plan, spends nothing
  python3 maps_and_websites.py --enrich accounts_to_enrich.csv --limit 10  # small paid test (10 searches)
  python3 maps_and_websites.py --enrich accounts_to_enrich.csv             # look up every account, then read websites

--enrich (name lookup, v6): for accounts we already have from registries (name and area, no website),
asks Google Maps for that company by name (1 paid search each), keeps the result only if the
name matches (Match = Yes, or Check when partly), then reads the website like step 2. Skips private
Airbnb hosts and numbered companies. Writes enrich_for_tracker_<date>.csv keyed by Account ID.

--exclude: download the Lead Tracker "Accounts" and "Do Not Contact" tabs as
CSV (File > Download > CSV) and pass them here. Any company whose domain,
email or name is already there is skipped.
"""
import argparse, csv, os, re, time
from datetime import date
from urllib.parse import unquote, urljoin, urlparse
import requests
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
TODAY = date.today().isoformat()

# Areas follow "Current Targeting Decisions" v1 (Drive, 2026-12-09), densest first.
# (search phrase location, Area label used in the Lead Tracker, Zone points)
GTA = [("Downtown Toronto", "Downtown Toronto", 15), ("North York Toronto", "North York", 12),
       ("Mississauga City Centre", "Mississauga City Centre", 12), ("Scarborough Toronto", "Scarborough", 10),
       ("Vaughan", "Vaughan", 10), ("Markham", "Markham/Richmond Hill", 8), ("Richmond Hill", "Markham/Richmond Hill", 8)]
COTTAGE = [("Blue Mountains", "Blue Mountains/Collingwood", 8), ("Collingwood", "Blue Mountains/Collingwood", 8),
           ("Wasaga Beach", "Blue Mountains/Collingwood", 8), ("Huntsville Muskoka", "Muskoka", 6),
           ("Bracebridge Muskoka", "Muskoka", 6), ("Gravenhurst Muskoka", "Muskoka", 6),
           ("Innisfil", "Lake Simcoe", 6), ("Barrie", "Lake Simcoe", 6), ("Orillia", "Lake Simcoe", 6)]

# segment: (Tier, Vertical label, search phrases)
SEGMENTS = {
    "str": ("1-PM", "V1 STR/MTR managers", ["Airbnb management", "short term rental management",
                                            "vacation rental management", "Airbnb co-host"]),
    "midterm": ("1-MTR", "V1 STR/MTR managers", ["corporate housing", "furnished rentals", "furnished executive suites"]),
    "cottage": ("1-PM", "V1 STR/MTR managers", ["cottage rental management", "cottage rental company"]),
    "residential": ("1-PM", "V2 Residential rental PMs", ["rental property management company", "residential property management"]),
    "condo": ("1-PM", "V3 Condo management", ["condo management company", "condominium property management"]),
    "builders": ("1-PM", "Reserve: builders", ["condo builder", "post construction cleaning general contractor"]),
    "commercial": ("1-PM", "Outside focus", ["commercial property management", "facility management company"]),
    "referral": ("Referral", "Referral", ["home staging company", "Airbnb interior design"]),
}
DEFAULT_SEGMENTS = ["str", "midterm", "residential", "condo"]
COTTAGE_SEGMENTS = {"str", "midterm", "cottage"}  # cottage country is V1 only

BAD_HOSTS = ("airbnb.", "vrbo.", "booking.com", "facebook.com", "instagram.com", "linkedin.com", "yelp.",
             "kijiji.", "google.", "linktr.ee")
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"\(?\b(?:416|647|437|905|289|365|705|249|519|226|613|343|1-?800|1-?888|1-?877|1-?866)\)?[\s.-]?\d{3}[\s.-]?\d{4}\b")
UNITS_RE = re.compile(r"(\d{2,4})\+?\s*(?:properties|units|homes|listings|suites|rentals|buildings|doors)", re.I)
NO_SOLICIT_RE = re.compile(r"no solicit|do not solicit|unsolicited (?:commercial )?(?:email|messages?)|not consent to receive", re.I)
FREEMAIL = ("gmail.", "hotmail.", "yahoo.", "outlook.", "icloud.", "live.", "rogers.", "bell.net", "sympatico.")
JUNK_EMAIL = ("sentry", "example", "wixpress", "domain.com", "yourname", "email.com", "godaddy", "@2x")
HEADERS = {"User-Agent": "research-script/1.0"}
USAGE_FILE = os.path.join(HERE, "places_usage.csv")

TRACKER_COLS = ["Account ID", "Account name", "Domain", "Tier", "Units (est.)", "Cities", "Source", "Source URL",
                "Captured on", "Contact name", "Role", "Email", "Email basis", "Phone", "Phone type", "Triggers",
                "Hook", "Units pts (auto)", "Zone pts (0-15)", "Trigger pts (0-20)", "Contact pts (0-15)",
                "Warm pts (0-15)", "Score (auto)", "Status", "Owner", "Next step", "Next step date", "Notes",
                "Vertical", "Area"]


# ---------- cost guard ----------
def used_this_month():
    if not os.path.exists(USAGE_FILE):
        return 0
    month = TODAY[:7]
    with open(USAGE_FILE) as f:
        return sum(int(r["searches"]) for r in csv.DictReader(f) if r["date"].startswith(month))


def log_usage(n):
    new = not os.path.exists(USAGE_FILE)
    with open(USAGE_FILE, "a", newline="") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["date", "searches"])
        w.writerow([TODAY, n])


# ---------- step 1: Google Maps ----------
def places_search(key, query, pages):
    out, token, calls = [], None, 0
    for _ in range(pages):
        body = {"textQuery": query, "regionCode": "CA", "pageSize": 20}
        if token:
            body["pageToken"] = token
        r = requests.post("https://places.googleapis.com/v1/places:searchText", json=body, timeout=30, headers={
            "X-Goog-Api-Key": key,
            "X-Goog-FieldMask": "places.displayName,places.websiteUri,places.nationalPhoneNumber,"
                                "places.formattedAddress,places.rating,places.userRatingCount,"
                                "places.googleMapsUri,places.businessStatus,nextPageToken"})
        calls += 1
        if r.status_code != 200:
            print("  Google said:", r.status_code, r.text[:300])
            r.raise_for_status()
        j = r.json()
        out += [p for p in j.get("places", []) if p.get("businessStatus", "OPERATIONAL") == "OPERATIONAL"]
        token = j.get("nextPageToken")
        if not token:
            break
        time.sleep(2)
    return out, calls


# ---------- step 2: websites ----------
CONTACT_HINT = re.compile(r"contact|about|team|owners|management|services|leadership|people|staff|our-story|who-we-are|meet", re.I)
GUESS_PATHS = ["/contact", "/contact-us", "/contact-us/", "/about", "/about-us"]


def decode_cfemail(hexstr):
    # Cloudflare "email protection" hides addresses as hex; this is the standard public decoding.
    try:
        k = int(hexstr[:2], 16)
        return "".join(chr(int(hexstr[i:i + 2], 16) ^ k) for i in range(2, len(hexstr), 2))
    except ValueError:
        return ""


def emails_in(t):
    out = list(EMAIL_RE.findall(unquote(t)))
    out += [decode_cfemail(h) for h in re.findall(r'data-cfemail=["\']([0-9a-fA-F]+)', t)]
    out += [decode_cfemail(h) for h in re.findall(r"email-protection#([0-9a-fA-F]+)", t)]
    # "name [at] domain [dot] ca" and "name (at) domain.ca"
    for m in re.finditer(r"([A-Za-z0-9._%+-]+)\s*[\[(]\s*at\s*[\])]\s*([A-Za-z0-9-]+(?:\s*(?:\.|[\[(]\s*dot\s*[\])])\s*[A-Za-z0-9-]+)+)", t, re.I):
        out.append(m.group(1) + "@" + re.sub(r"\s*[\[(]\s*dot\s*[\])]\s*|\s+", ".", m.group(2)))
    return [e for e in out if e and EMAIL_RE.fullmatch(e)]


ROLE_PRIORITY = [  # lower index = more likely the decision maker for cleaning contracts
    r"\bowner\b|\bfounder\b|co-founder|\bprincipal\b|\bpresident\b|\bceo\b|chief executive",
    r"managing director|general manager|vice president|\bvp\b|director of operations|operations director|chief operating|\bcoo\b",
    r"operations manager|director|head of|portfolio manager|regional manager|senior property manager|property manager|building manager|facility manager|facilities manager|community manager|property administrator",
]
ROLE_RE = re.compile("|".join(ROLE_PRIORITY), re.I)
NOT_NAME = re.compile(r"property|management|services|service|team|contact|about|inc|ltd|limited|corp|group|solutions|"
                      r"manager|director|president|owner|founder|office|home|our|the|and|for|with|your|get|call|email|"
                      r"learn|read|more|view|meet|staff|leadership|careers|quote|compare|favs|annual|client|retention|login|tenant|resident|guest|toronto|ontario|canada|residential|"
                      r"commercial|condo|rental|rentals|realty|real|estate|properties", re.I)
ROLE_BAD = re.compile(r"\b(login|log in|say|partner|stay|retention|what|why|how|review|guest|testimonial|client|tenant|resident|owners|view|compare|favs|apply|book|join|careers|hiring)\b", re.I)
NAME_RE = re.compile(r"^[A-Z][a-zA-Z'\u2019.-]+(?: [A-Z][a-zA-Z'\u2019.-]+){1,3}$")


def role_rank(text):
    for i, pat in enumerate(ROLE_PRIORITY):
        if re.search(pat, text, re.I):
            return i
    return None


def page_lines(html):
    h = re.sub(r"(?is)<(script|style|noscript|svg|head).*?</\1>", " ", html)
    h = re.sub(r"(?i)<(br|/p|/div|/li|/h[1-6]|/tr|/td|/span|/a|/strong|/b)[^>]*>", "\n", h)
    h = re.sub(r"<[^>]+>", " ", h)
    from html import unescape
    return [re.sub(r"\s+", " ", unescape(x)).strip() for x in h.split("\n") if x.strip()]


def extract_people(html, page_url):
    """Published names and job titles from a team/about page. Individuals only if the page prints both a
    name and a job title next to each other. Returns [{name, role, rank, url}]."""
    lines = [l for l in page_lines(html) if len(l) < 90]
    out, seen = [], set()
    for i, line in enumerate(lines):
        if not ROLE_RE.search(line) or len(line) > 70:
            continue
        cands = []
        m = re.match(r"^(.+?)\s*[,\u2013\u2014|:-]\s*(.+)$", line)  # "Name, Title" or "Name - Title"
        if m and NAME_RE.match(m.group(1).strip()) and ROLE_RE.search(m.group(2)):
            cands.append((m.group(1).strip(), m.group(2).strip()))
        m = re.match(r"^(.+?)\s*[,\u2013\u2014|:-]\s*(.+)$", line)  # "Title, Name"
        if m and NAME_RE.match(m.group(2).strip()) and ROLE_RE.search(m.group(1)):
            cands.append((m.group(2).strip(), m.group(1).strip()))
        for j in (i - 1, i + 1, i - 2):  # name on the line just before or after the title
            if 0 <= j < len(lines) and NAME_RE.match(lines[j]) and not ROLE_RE.search(lines[j]):
                cands.append((lines[j], line))
                break
        for name, role in cands:
            toks = name.split()
            if ROLE_BAD.search(role) or len(role.split()) > 6:
                continue
            if any(NOT_NAME.fullmatch(t.strip(".,")) for t in toks) or len(toks) > 4:
                continue
            if name.lower() in seen:
                continue
            seen.add(name.lower())
            out.append({"name": name, "role": role, "rank": role_rank(role), "url": page_url})
            break
    return out


def person_email(person, emails):
    """A published email whose local part clearly matches the person's name (first.last, flast, first)."""
    toks = [re.sub(r"[^a-z]", "", t.lower()) for t in person["name"].split()]
    first, last = toks[0], toks[-1]
    for e in emails:
        local = e.split("@")[0].lower()
        if local in (first, last, first + last, first + "." + last, first[0] + last, first + last[0], first + "_" + last):
            return e
    return ""


def scrape_site(url):
    found = {"emails": {}, "phones": set(), "units_claimed": None, "no_solicit": False, "blocked": False, "people": []}
    if not url.startswith("http"):
        url = "https://" + url
    r = None
    for attempt in (1, 2):  # one retry: some sites time out the first time
        try:
            r = requests.get(url, headers=HEADERS, timeout=25)
            break
        except Exception:
            time.sleep(3)
    if r is None:
        return found
    try:
        html = r.text
        if r.status_code in (401, 403, 405, 429, 503):
            found["blocked"] = True  # site refuses scripts: check it by hand, never work around it
            return found
        url = r.url  # follow redirects (e.g. to www.)
    except Exception:
        return found
    host = urlparse(url).netloc
    links = []
    for href in re.findall(r'href=["\']([^"\']+)["\']', html):
        if href.lower().startswith("mailto:"):
            for e in EMAIL_RE.findall(unquote(href[7:].split("?")[0])):
                found["emails"].setdefault(e.strip().lower(), url)
        else:
            links.append(href)
    # Script-built menus: also pick up same-site URLs that appear anywhere in the page source.
    links += re.findall(r"https?://" + re.escape(host) + r"/[A-Za-z0-9_\-/]*", html)
    cand = []
    for href in links:
        full = urljoin(url, href).split("#")[0].split("?")[0]
        if urlparse(full).netloc == host and CONTACT_HINT.search(urlparse(full).path) and full not in cand:
            cand.append(full)
    cand.sort(key=lambda u: 0 if "contact" in u.lower() else 1)  # contact pages first
    if not any("contact" in u.lower() for u in cand):
        cand = [urljoin(url, g) for g in GUESS_PATHS[:2]] + cand
    pages = [url] + [c for c in cand if c.rstrip("/") != url.rstrip("/")][:7]
    units = []
    for p in pages:
        try:
            if p == url:
                t = html
            else:
                rp = requests.get(p, headers=HEADERS, timeout=20)
                if rp.status_code != 200:
                    continue
                t = rp.text
        except Exception:
            continue
        for e in emails_in(t):
            e = e.lower().rstrip(".")
            if not e.endswith((".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif")) and not any(j in e for j in JUNK_EMAIL):
                found["emails"].setdefault(e, p)
        found["phones"].update(PHONE_RE.findall(t))
        found["people"] += extract_people(t, p)
        units += [int(x) for x in UNITS_RE.findall(t) if int(x) < 2000]
        if NO_SOLICIT_RE.search(t):
            found["no_solicit"] = True
        time.sleep(1.5)
    found["units_claimed"] = max(units) if units else None
    return found


# ---------- step 3: score + dedupe ----------
def load_zone_points():
    path = os.path.join(HERE, "str_density_by_fsa.csv")  # made by toronto_str_density.py
    if os.path.exists(path):
        d = pd.read_csv(path)
        return dict(zip(d.fsa.astype(str), d.zone_pts.astype(int)))
    return {}


def zone_points(address, region, zones):
    m = re.search(r"\b([A-Z]\d[A-Z])\s?\d[A-Z]\d\b", str(address).upper())
    if m and m.group(1) in zones:
        return zones[m.group(1)]
    if "toronto" in str(address).lower():
        return 10
    return 8 if region == "GTA" else 5


def units_points(n):
    return 35 if n >= 20 else 28 if n >= 10 else 18 if n >= 3 else 6


def norm_name(s):
    s = re.sub(r"[^a-z0-9 ]", " ", str(s).lower())
    s = re.sub(r"\b(inc|ltd|corp|corporation|limited|the|co|company)\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def load_exclusions(files):
    domains, emails, names = set(), set(), set()
    for f in files or []:
        d = pd.read_csv(f, dtype=str).fillna("")
        cols = {c.lower(): c for c in d.columns}
        for c in ("domain",):
            if c in cols:
                domains |= {x.lower().replace("www.", "").strip() for x in d[cols[c]] if x}
        for c in ("email",):
            if c in cols:
                emails |= {x.lower().strip() for x in d[cols[c]] if x}
                domains |= {x.split("@")[1].lower() for x in d[cols[c]] if "@" in x and not x.split("@")[1].startswith(FREEMAIL)}
        for c in ("account name", "company or name", "partner", "name"):
            if c in cols:
                names |= {norm_name(x) for x in d[cols[c]] if x}
    print(f"Excluding {len(domains)} domains, {len(names)} names already known.")
    return domains, emails, names


# ---------- name lookup: fill in accounts we already have (v6) ----------
HINT_WORDS = re.compile(r"manag|propert|realty|real estate|homes|rental|suites|stays|condo|living|group|apartments|residen|corp|inc\b|ltd\b|limited", re.I)
GENERIC_WORDS = re.compile(r"^(manag\w*|propert\w*|realty|real|estate|homes?|rentals?|suites|stays|condo\w*|living|group|"
                           r"apartments?|residen\w*|services?|services|holdings|investments?|canada|ontario|toronto|"
                           r"gta|inc|ltd|lp|corp|limited|and|of|pm|mgmt)$", re.I)
VERTICAL_HINT = {"V1": "rental management", "V2": "property management", "V3": "condo management"}
SKIP_NAME = re.compile(r"\(Airbnb host \d+\)|^\d{4,}\s*(ontario|canada)?\s*(inc|ltd|limited|corp)?\.?$", re.I)


PEOPLE_SOURCES = re.compile(r"inside airbnb|short-term rental licen|str licen|rental licence registry", re.I)
BUSINESS_WORD = re.compile(r"manag|propert|realty|real estate|homes?\b|rental|suites|stays|condo|living|group|apartment|residen|"
                           r"corp|\binc\b|ltd|limited|\blp\b|holdings|investment|company|services|hospitality|host|vacation|"
                           r"cottage|chalet|resort|lodge|\binn\b|maid|clean|hands|care|valet|concierge|estates?|developments?|"
                           r"enterprises|capital|partners|associates|trust|ventures|solutions|\bco\b|&", re.I)
_FIRST = None


def first_names():
    global _FIRST
    if _FIRST is None:
        path = os.path.join(HERE, "first_names.txt")
        _FIRST = set(open(path).read().split()) if os.path.exists(path) else set()
    return _FIRST


def business_part(name):
    """'Shawn Mahoney -Caring Hands' -> 'Caring Hands'; 'Simply Maid C/O Johnston Anne-Marie' -> 'Simply Maid'."""
    parts = [p.strip(" ,;-") for p in re.split(r"\s+-\s*|\s*-\s+|\bc/o\b", name, flags=re.I) if p.strip(" ,;-")]
    biz = [p for p in parts if BUSINESS_WORD.search(p)]
    return biz[0] if len(parts) > 1 and biz else name


def looks_like_person(r):
    """Only on lists where private people appear (Airbnb hosts, town licence lists). Both tests must pass:
    a common first name, and no business word. Registry firms (CMRAO, RentSafeTO) are never skipped."""
    if not PEOPLE_SOURCES.search(r.get("Source", "")):
        return False
    name = r.get("Account name", "")
    if BUSINESS_WORD.search(name):
        return False
    toks = [t.lower() for t in re.findall(r"[A-Za-z]+", name)]
    return 1 <= len(toks) <= 3 and any(t in first_names() for t in toks)


def clean_name(name):
    # Registry names sometimes carry phone numbers or notes ("... Corp.  Ph905 470 1244 ,Cell ...")
    name = re.split(r"\s(?:ph|tel|cell|phone)\.?\s?:?\s?\(?\d", name, flags=re.I)[0]
    return business_part(re.sub(r"\s+", " ", name).strip(" ,;-"))


def lookup_query(r):
    name = clean_name(r.get("Account name", ""))
    v = r.get("Vertical", "")[:2]
    hint = "" if HINT_WORDS.search(name) or BUSINESS_WORD.search(name) else VERTICAL_HINT.get(v, "")
    area = r.get("Area", "")
    city = r.get("Cities", "").split(":")[0].split(",")[0].split("(")[0].strip()
    if area and not area.startswith(("Multi", "Toronto, outside")):
        place = area.split("/")[0]
    elif city:
        place = city
    elif v == "V1" or v == "V2" or "Toronto" in area:
        place = "Toronto"
    else:
        place = ""
    return " ".join(x for x in (name, hint, place, "Ontario") if x)


def name_match(a, b):
    """0..1: best of: full names, their name before ' | ' or ' - ', and each half of our 'A & B'."""
    ours = [a] + ([x for x in re.split(r"\s+(?:&|and)\s+", a) if x] if re.search(r"\s(?:&|and)\s", a) else [])
    theirs = [b] + [x for x in re.split(r"\s+[|\-–—:]\s+", b)[:1] if x != b]
    return max(_name_match(x, y) for x in ours for y in theirs)


def _name_match(a, b):
    from difflib import SequenceMatcher
    na, nb = norm_name(a), norm_name(b)
    if not na or not nb:
        return 0.0
    ta, tb = set(na.split()), set(nb.split())
    core = {t for t in ta if not GENERIC_WORDS.search(t)} or ta   # distinctive words of our name
    overlap = len(core & tb) / len(core)     # share of our distinctive words found in theirs
    seq = SequenceMatcher(None, na, nb).ratio()
    score = max(overlap * 0.9 + 0.1 * seq, seq)
    # Extra words in their name that are not ordinary business words ("Stratford" vs "Stratford Festival")
    extra = [t for t in tb - ta if not GENERIC_WORDS.search(t) and not any(t in x or x in t for x in ta)]
    return round(max(0.0, score - 0.25 * len(extra)), 2)


def places_lookup(key, query):
    r = requests.post("https://places.googleapis.com/v1/places:searchText", timeout=30,
                      json={"textQuery": query, "regionCode": "CA", "pageSize": 3},
                      headers={"X-Goog-Api-Key": key,
                               "X-Goog-FieldMask": "places.displayName,places.websiteUri,places.nationalPhoneNumber,"
                                                   "places.formattedAddress,places.rating,places.userRatingCount,"
                                                   "places.googleMapsUri,places.businessStatus"})
    if r.status_code != 200:
        print("  Google said:", r.status_code, r.text[:300])
        r.raise_for_status()
    return r.json().get("places", [])


ENRICH_COLS = ["Account ID", "Account name", "Vertical", "Match", "Match score", "Maps name", "Maps address", "Domain", "Website",
               "Phone", "Phone type", "Contact name", "Role", "Email", "Email basis", "Source URL", "Units (est.)",
               "Google rating", "Google reviews", "Maps link", "Enrich note", "Searched for"]


def read_site_into(x):
    """Website step for one enrich row (free): published emails, team names, phone, size."""
    f = scrape_site(x["Website"])
    dom = x["Domain"]
    emails = sorted(f["emails"].items(), key=lambda kv: (not kv[0].endswith(dom), kv[0].split("@")[0] not in ("info", "hello", "contact", "office", "admin", "ops", "operations"), kv[0]))
    ppl = sorted((p for p in f.get("people", []) if p["rank"] is not None), key=lambda p: p["rank"])
    notes = []
    if f["no_solicit"]:
        notes.append("SITE HAS A NO-SOLICITATION NOTE: do not email; phone or referral only.")
    elif emails:
        x["Email"], x["Source URL"] = emails[0]
        x["Email basis"] = "Published on company website"
        if x["Email"].split("@")[1].startswith(FREEMAIL):
            notes.append("Email is free-mail (Gmail etc.): published on their site, but check it is the business address.")
    if ppl:
        x["Contact name"], x["Role"] = ppl[0]["name"], ppl[0]["role"]
        notes.append(f"Contact name and title as published on {ppl[0]['url']}.")
        pe = person_email(ppl[0], f["emails"])
        if pe and not f["no_solicit"]:
            x["Email"], x["Source URL"], x["Email basis"] = pe, f["emails"][pe], "Published on company website"
        if len(ppl) > 1:
            notes.append("Other published people: " + "; ".join(f"{p['name']} ({p['role']})" for p in ppl[1:4]))
    if len(emails) > 1:
        notes.append("Other emails: " + "; ".join(e for e, _ in emails[1:4] if e != x["Email"]))
    if f.get("blocked"):
        notes.append("Website refuses automated visits: open it by hand for the email.")
    if not x["Phone"] and f["phones"]:
        x["Phone"], x["Phone type"] = sorted(f["phones"])[0], "Business line"
    if f["units_claimed"]:
        x["Units (est.)"] = f["units_claimed"]
    x["Enrich note"] = " ".join(notes)


def enrich(a):
    rows = pd.read_csv(a.enrich, dtype=str).fillna("").to_dict("records")
    # Accounts already looked up in an earlier run (any enrich_for_tracker_*.csv here) are not paid for twice.
    import glob
    prev = pd.concat([pd.read_csv(f, dtype=str).fillna("") for f in sorted(glob.glob(os.path.join(a.outdir, "enrich_for_tracker_*.csv")))]
                     or [pd.DataFrame(columns=ENRICH_COLS)], ignore_index=True)
    done_ids = set(prev["Account ID"]) - {""}
    todo, have_site, private, people, already = [], 0, 0, [], 0
    for r in rows:
        if r.get("Domain"):
            have_site += 1
        elif not r.get("Account name") or SKIP_NAME.search(r["Account name"]):
            private += 1
        elif r.get("Account ID") in done_ids:
            already += 1
        elif looks_like_person(r):
            people.append(r)
        else:
            todo.append(r)
    if a.limit:
        todo = todo[:a.limit]
    used = used_this_month()
    print(f"Skipped: {private} private Airbnb hosts or numbered companies, {len(people)} names that look like a person, "
          f"{already} already looked up, {have_site} that already have a website.")
    if people:
        print("Names skipped as a person (still in the tracker; phone or call list):")
        for r in people:
            print(f"   {r.get('Account ID', '')}  {r['Account name']}  ({r.get('Phone') or 'no phone'})")
    print(f"Name lookup: {len(todo)} accounts to look up = {len(todo)} paid Maps searches. "
          f"Used this month so far: {used}. Budget: {a.monthly_budget}.")
    if a.dry_run:
        for r in todo[:8]:
            print("  e.g.", lookup_query(r))
        return
    if not todo:
        return print("Nothing new to look up.")
    if used + len(todo) > a.monthly_budget:
        exit(f"Stopping: this would take the month to {used + len(todo)} searches (budget {a.monthly_budget}). "
             "Use --limit, or wait until next month.")
    key = os.environ.get("GOOGLE_PLACES_API_KEY") or exit("Set GOOGLE_PLACES_API_KEY first (see top of file).")
    path = os.path.join(a.outdir, f"enrich_for_tracker_{TODAY}.csv")
    saved = pd.read_csv(path, dtype=str).fillna("").to_dict("records") if os.path.exists(path) else []

    def save():  # written after EVERY account, so a crash or closed lid loses at most one search
        pd.DataFrame(saved).reindex(columns=ENRICH_COLS).to_csv(path, index=False)

    out, calls = [], 0
    try:
        for i, r in enumerate(todo, 1):
            q = lookup_query(r)
            places = [p for p in places_lookup(key, q) if p.get("businessStatus", "OPERATIONAL") == "OPERATIONAL"]
            calls += 1
            log_usage(1)  # counted at once, never lost
            best, score = None, 0.0
            for p in places:
                s = name_match(clean_name(r["Account name"]), p.get("displayName", {}).get("text", ""))
                if s > score:
                    best, score = p, s
            match = "Yes" if score >= 0.75 else "Check" if score >= 0.5 else "No"
            row = {c: "" for c in ENRICH_COLS}
            row.update({"Account ID": r.get("Account ID", ""), "Account name": r["Account name"], "Vertical": r.get("Vertical", ""), "Searched for": q,
                        "Match": match, "Match score": score})
            if best and match != "No":
                site = best.get("websiteUri", "") or ""
                if any(b in site for b in BAD_HOSTS):
                    site = ""
                row.update({"Maps name": best.get("displayName", {}).get("text", ""),
                            "Maps address": best.get("formattedAddress", ""),
                            "Website": site, "Domain": urlparse(site).netloc.replace("www.", "").lower() if site else "",
                            "Phone": best.get("nationalPhoneNumber", ""),
                            "Phone type": "Business line" if best.get("nationalPhoneNumber") else "",
                            "Google rating": best.get("rating", ""), "Google reviews": best.get("userRatingCount", ""),
                            "Maps link": best.get("googleMapsUri", "")})
                if row["Website"] and not a.no_websites:
                    read_site_into(row)
            if match == "Check":
                row["Enrich note"] = ("Name only partly matches Google Maps: check it is the same company. " + row["Enrich note"]).strip()
            elif match == "No":
                row["Enrich note"] = "No confident Google Maps match."
            out.append(row)
            saved = [x for x in saved if x.get("Account ID") != row["Account ID"]] + [row]
            save()
            print(f"[{i}/{len(todo)}] {r['Account name'][:34]:34} {match:5} {row['Domain'][:28]:28} {row['Email'] or '-'}")
            time.sleep(0.3)
    finally:
        print(f"Maps searches this run: {calls}. This month: {used + calls}.")

    m = sum(x["Match"] != "No" for x in out)
    print(f"\nSaved {len(out)} new rows to {path} ({len(saved)} in the file): {m} matched on Maps, "
          f"{sum(bool(x['Website']) for x in out)} with a website, {sum(bool(x['Email']) for x in out)} with a published email, "
          f"{sum(bool(x['Contact name']) for x in out)} with a named person.")
    print("If the run stopped part way, just run the same command again: it carries on where it stopped.")


def main():
    ap = argparse.ArgumentParser(description="Find property managers on Google Maps and their published emails.")
    ap.add_argument("--segments", nargs="+", default=DEFAULT_SEGMENTS, choices=list(SEGMENTS))
    ap.add_argument("--region", choices=["gta", "cottage", "both"], default="gta")
    ap.add_argument("--cities", nargs="+", help='Override the area list, e.g. --cities "Downtown Toronto" Vaughan')
    ap.add_argument("--pages", type=int, default=1, help="Result pages per search (20 each, max 3). Each page = 1 paid search.")
    ap.add_argument("--monthly-budget", type=int, default=900, help="Stop before this many Maps searches this month.")
    ap.add_argument("--exclude", nargs="*", help="CSV exports of Lead Tracker Accounts / Do Not Contact / Referral Partners")
    ap.add_argument("--websites-only", help="CSV with a 'website' column (and optional 'name'); skips Google Maps")
    ap.add_argument("--enrich", help="Lead Tracker Accounts CSV: look up each company by name on Maps, then read its website")
    ap.add_argument("--limit", type=int, help="With --enrich: only the first N accounts (for a small test)")
    ap.add_argument("--no-websites", action="store_true", help="With --enrich: Maps lookup only, skip reading websites")
    ap.add_argument("--dry-run", action="store_true", help="Only print the plan and the search count")
    ap.add_argument("--outdir", default=HERE)
    a = ap.parse_args()
    if a.enrich:
        return enrich(a)

    if a.cities:
        known = {c[0].lower(): (c, "GTA") for c in GTA} | {c[0].lower(): (c, "Cottage") for c in COTTAGE}
        cities = [known.get(c.lower(), ((c, c, 5), "Other")) for c in a.cities]
    else:
        cities = ([(c, "GTA") for c in GTA] if a.region in ("gta", "both") else []) + \
                 ([(c, "Cottage") for c in COTTAGE] if a.region in ("cottage", "both") else [])
    jobs = [(city, region, seg, ph) for city, region in cities for seg in a.segments for ph in SEGMENTS[seg][2]
            if region != "Cottage" or seg in COTTAGE_SEGMENTS]
    planned = len(jobs) * max(1, min(a.pages, 3))
    used = used_this_month()

    ex_domains, ex_emails, ex_names = load_exclusions(a.exclude)
    zones = load_zone_points()
    seen, biz, no_site = set(ex_domains), [], []

    if a.websites_only:
        for r in pd.read_csv(a.websites_only, dtype=str).fillna("").to_dict("records"):
            site = r.get("website", "").strip()
            if site and not site.startswith("http"):
                site = "https://" + site
            dom = urlparse(site).netloc.replace("www.", "")
            if dom and dom not in seen:
                seen.add(dom)
                biz.append({"name": r.get("name") or dom, "website": site, "domain": dom, "region": "GTA",
                            "segment": r.get("segment", "manual"), "tier": r.get("tier", "1-PM"),
                            "vertical": r.get("vertical", ""), "area": r.get("area", ""),
                            "query": "manual list", "source": r.get("source", "Manual list") + " + company website"})
    elif os.path.exists(os.path.join(a.outdir, f"discovery_maps_{TODAY}.json")) and not a.dry_run:
        # Maps already searched today: reuse the saved results (no new paid searches), carry on with websites.
        import json
        biz = json.load(open(os.path.join(a.outdir, f"discovery_maps_{TODAY}.json")))
        print(f"Reusing today's saved Maps results ({len(biz)} businesses); no new searches.")
    else:
        print(f"Plan: {len(jobs)} phrase x city searches, up to {planned} paid Maps searches. "
              f"Used this month so far: {used}. Budget: {a.monthly_budget}.")
        if a.dry_run:
            return
        if used + planned > a.monthly_budget:
            exit(f"Stopping: this run could take the month to {used + planned} searches (budget {a.monthly_budget}). "
                 "Use fewer --segments or --cities, or wait until next month.")
        key = os.environ.get("GOOGLE_PLACES_API_KEY") or exit("Set GOOGLE_PLACES_API_KEY first (see top of file).")
        calls = 0
        try:
            for (city, area, zpts), region, seg, ph in jobs:
                tier, vertical = SEGMENTS[seg][0], SEGMENTS[seg][1]
                places, n = places_search(key, f"{ph} {city} Ontario", max(1, min(a.pages, 3)))
                calls += n
                log_usage(n)  # counted at once, never lost
                for p in places:
                    site = p.get("websiteUri", "") or ""
                    name = p.get("displayName", {}).get("text", "")
                    dom = urlparse(site).netloc.replace("www.", "").lower() if site else ""
                    key_ = dom or norm_name(name)
                    if key_ in seen or norm_name(name) in ex_names:
                        continue
                    if not site or any(b in site for b in BAD_HOSTS):
                        # Quality gate: no own website = not a lead for now. Kept (free) in a side file for later.
                        seen.add(key_)
                        no_site.append({"Account name": name, "Phone": p.get("nationalPhoneNumber", ""),
                                        "Address": p.get("formattedAddress", ""), "Other web page": site,
                                        "Google rating": p.get("rating", ""), "Google reviews": p.get("userRatingCount", ""),
                                        "Maps link": p.get("googleMapsUri", ""), "Vertical": vertical, "Area": area,
                                        "Found by": f"Google Maps search '{ph} {city}'", "Captured on": TODAY})
                        continue
                    seen.add(key_)
                    biz.append({"name": name, "website": site, "domain": dom, "phone": p.get("nationalPhoneNumber", ""),
                                "address": p.get("formattedAddress", ""), "rating": p.get("rating"),
                                "reviews": p.get("userRatingCount"), "maps_url": p.get("googleMapsUri"),
                                "region": region, "city": city, "area": area, "zone_pts": zpts,
                                "segment": seg, "tier": tier, "vertical": vertical,
                                "query": f"{ph} {city}", "source": f"Google Maps search '{ph} {city}' + company website"})
                print(f"{area:26} {ph:40} new businesses so far: {len(biz)}")
        finally:
            print(f"Maps searches this run: {calls}. This month: {used + calls}.")
            import json
            json.dump(biz, open(os.path.join(a.outdir, f"discovery_maps_{TODAY}.json"), "w"))
            if no_site:
                ns = os.path.join(a.outdir, f"no_website_{TODAY}.csv")
                pd.DataFrame(no_site).to_csv(ns, index=False)
                print(f"Saved {len(no_site)} businesses with no website of their own to {ns} (not leads for now).")

    import json
    prog_path = os.path.join(a.outdir, f"discovery_sites_{TODAY}.jsonl")
    done = {}
    if os.path.exists(prog_path) and not a.websites_only:
        for line in open(prog_path):
            try:
                x = json.loads(line)
                done[x["website"]] = x
            except Exception:
                pass
    rows = []
    for i, b in enumerate(biz, 1):
        if b["website"] in done:  # read in an earlier (interrupted) run
            rows.append(done[b["website"]])
            continue
        if os.environ.get("SHARD"):  # SHARD=k/N: only every Nth site (to read sites in parallel)
            k, n = map(int, os.environ["SHARD"].split("/"))
            if i % n != k:
                continue
        f = scrape_site(b["website"])
        dom = b["domain"]
        emails = sorted(f["emails"].items(), key=lambda kv: (not kv[0].endswith(dom), kv[0].split("@")[0] not in ("info", "hello", "contact", "office", "admin", "ops", "operations"), kv[0]))
        emails = [(e, src) for e, src in emails if e not in ex_emails]
        b["email"], b["email_source_url"] = emails[0] if emails else ("", "")
        b["other_emails"] = "; ".join(e for e, _ in emails[1:4])
        b["freemail"] = bool(b["email"]) and b["email"].split("@")[1].startswith(FREEMAIL)
        b["no_solicit"] = f["no_solicit"]
        b["blocked"] = f.get("blocked", False)
        ppl = sorted((x for x in f.get("people", []) if x["rank"] is not None), key=lambda x: x["rank"])
        b["person"] = ppl[0] if ppl else None
        b["other_people"] = "; ".join(f"{x['name']} ({x['role']})" for x in ppl[1:4])
        if b["person"] and not f["no_solicit"]:
            pe = person_email(b["person"], f["emails"])
            if pe and pe not in ex_emails:
                b["person_email"], b["person_email_url"] = pe, f["emails"][pe]
        if not b.get("phone") and f["phones"]:
            b["phone"] = sorted(f["phones"])[0]
        b["units_claimed"] = f["units_claimed"]
        rows.append(b)
        if not a.websites_only:
            with open(prog_path, "a") as fh:
                fh.write(json.dumps(b, default=str) + "\n")
        print(f"[{i}/{len(biz)}] {b['name'][:40]:40} {b['email'] or ('(site blocks scripts)' if b['blocked'] else '-')}")

    refs = [b for b in rows if b["tier"] == "Referral"]
    leads = [b for b in rows if b["tier"] != "Referral"]

    out = []
    for b in leads:
        n = b.get("units_claimed") or 0
        u = units_points(n) if n else 18  # unknown size: assume the 3-9 band
        z = b.get("zone_pts") or zone_points(b.get("address", ""), b.get("region"), zones)
        email_ok = b["email"] and not b["freemail"] and not b["no_solicit"]
        c = (8 if email_ok else 0) + (7 if b.get("phone") else 0)
        notes = [f"Segment: {b['segment']}."]
        notes.append(f"Site claims {n} properties." if n else "Units are an assumption (no count on site).")
        if b.get("rating"):
            notes.append(f"Google {b['rating']} stars ({b.get('reviews')} reviews): {b.get('maps_url', '')}")
        if b["freemail"]:
            notes.append("Email is free-mail: check it is the business address before use.")
        if b["no_solicit"]:
            notes.append("SITE HAS A NO-SOLICITATION NOTE: do not email; phone or referral only.")
        if b.get("blocked"):
            notes.append("Website refuses automated visits: open it by hand (or ask Claude to read it in the browser) for the email.")
        if b.get("person"):
            notes.append(f"Contact name and title as published on {b['person']['url']}.")
        if b.get("other_people"):
            notes.append("Other published people: " + b["other_people"])
        if b["other_emails"]:
            notes.append("Other emails: " + b["other_emails"])
        out.append({
            "Account ID": "", "Account name": b["name"], "Domain": b["domain"], "Tier": b["tier"],
            "Units (est.)": n or "", "Cities": b.get("city", ""), "Source": b["source"],
            "Source URL": b.get("person_email_url") or b["email_source_url"] or b["website"], "Captured on": TODAY,
            "Contact name": (b["person"]["name"] if b.get("person") else ""), "Role": (b["person"]["role"] if b.get("person") else ""),
            "Email": (b.get("person_email") or b["email"]) if not b["no_solicit"] else "",
            "Email basis": "Published on company website" if (b.get("person_email") or b["email"]) and not b["no_solicit"] else "",
            "Phone": b.get("phone", ""), "Phone type": "Business line" if b.get("phone") else "",
            "Triggers": "", "Hook": "", "Units pts (auto)": "", "Zone pts (0-15)": z, "Trigger pts (0-20)": 0,
            "Contact pts (0-15)": c, "Warm pts (0-15)": 0, "Score (auto)": "", "Status": "Lead", "Owner": "",
            "Next step": "Verify email, then draft first touch for approval" if email_ok else "Find a published email or call the business line",
            "Next step date": "", "Notes": " ".join(notes), "Vertical": b.get("vertical", ""),
            "Area": b.get("area", ""), "_score": u + z + c})
    df = pd.DataFrame(out, columns=TRACKER_COLS + ["_score"])
    df = df.sort_values("_score", ascending=False).drop(columns="_score")
    path = os.path.join(a.outdir, f"leads_for_tracker_{TODAY}.csv")
    df.to_csv(path, index=False)
    print(f"Saved {len(df)} leads to {path} ({(df['Email'] != '').sum()} with a published email).")

    if refs:
        r = pd.DataFrame([{"Partner": b["name"], "Type": b["query"].rsplit(" ", 1)[0], "Contact name": "",
                           "Email": b["email"] if not b["no_solicit"] else "", "Phone": b.get("phone", ""),
                           "Source URL": b["email_source_url"] or b["website"], "Fee terms": "", "Status": "Lead",
                           "Referrals received": "", "Properties signed": "",
                           "Notes": f"Found via Google Maps '{b['query']}' on {TODAY}." + (" NO-SOLICITATION NOTE on site." if b["no_solicit"] else "")}
                          for b in refs])
        rpath = os.path.join(a.outdir, f"referral_partners_{TODAY}.csv")
        r.to_csv(rpath, index=False)
        print(f"Saved {len(r)} referral partners to {rpath}.")


if __name__ == "__main__":
    main()
