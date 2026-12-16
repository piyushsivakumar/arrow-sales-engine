#!/usr/bin/env python3
"""
Decision-maker finder for Arrow Janitor Service.  (v1, 2026-12-10)

Step AFTER company sourcing. Give it a list of companies (Lead Tracker
Accounts CSV, or any results CSV from the company scripts) and it finds the
person to talk to at each one: name, title, direct business email and phone,
plus WHERE each detail came from (CASL proof).

How it works, in plain words:
  1. Free: reads the company's own website (team / about / leadership pages)
     and pulls out names with job titles, and personal emails published there
     (for example jane@company.ca). Reuses the website reader in
     maps_and_websites.py, so keep both files in the same folder.
  2. Paid, only if you have saved that tool's key (skipped otherwise):
       Hunter  (HUNTER_API_KEY)  people + emails found on public web pages,
                                 with the page each was seen on. Best fit for CASL.
       Apollo  (APOLLO_API_KEY)  names + titles from its database (free search).
                                 With --apollo-reveal it also unlocks the email of
                                 the top person (1 credit each).
       Lusha   (LUSHA_API_KEY)   with --lusha-phones, direct phone of the top
                                 person (about 10 credits each).
       Hunter verifier           with --verify, checks the chosen email (0.5 credit).
  3. Ranks people by how likely they are to buy cleaning in that vertical
     (owner / operations first; see ROLE_POINTS) and picks a main contact
     plus up to 2 backups.
  4. Marks every contact "OK to cold email?" under CASL:
       Yes  only if the email is published on a public page we can point to.
       No   if it came from a database with no public page, or the site has a
            no-solicitation note. Those people get a call, or we write to the
            company's published inbox and name them ("Attn: Jane Doe").
  5. Skips anyone on the Do Not Contact list. Nothing is ever sent.

Run it (Mac Terminal, in the lead-sourcing folder):
  python3 decision_makers.py accounts.csv --dnc dnc.csv                 # free only
  python3 decision_makers.py accounts.csv --dnc dnc.csv --limit 10      # try 10 first
  python3 decision_makers.py accounts.csv --dnc dnc.csv --only-missing  # skip rows that already have a contact
  python3 decision_makers.py accounts.csv --dnc dnc.csv --apollo-reveal --verify
  python3 decision_makers.py accounts.csv --dry-run                     # shows credits it would use, spends nothing

Paid keys are read from Terminal, never typed into chat:
  echo 'export HUNTER_API_KEY=PASTE_KEY' >> ~/.zshrc && source ~/.zshrc

Outputs (same folder):
  decision_makers_<date>.csv  one row per company: main contact, ready for Lead
                              Tracker columns J to O (Contact name .. Phone type)
  people_found_<date>.csv     every person found, with source, for checking by hand
  enrichment_usage.csv        running count of paid credits (cost guard)
"""
import argparse, csv, os, re, sys, time
from datetime import date
from html import unescape
from urllib.parse import urljoin, urlparse

import pandas as pd
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from maps_and_websites import (EMAIL_RE, FREEMAIL, HEADERS, JUNK_EMAIL, NO_SOLICIT_RE,  # noqa: E402
                               PHONE_RE, emails_in, norm_name)

TODAY = date.today().isoformat()
USAGE_FILE = os.path.join(HERE, "enrichment_usage.csv")

# ---------------- who we want, by vertical ----------------
# (pattern, points). Highest match wins. Tuned to who signs off on cleaning work.
COMMON_LOW = [(r"former|past |retired|emeritus|account|bookkeep|marketing|social media|leasing (agent|consultant)|receptionist|admin(istrative)? assist|"
               r"human resources|\bhr\b|recruit|\bit\b|software|developer|designer|photographer|intern", 1)]
ROLE_POINTS = {
    "V1": [(r"owner|founder|\bceo\b|president|managing (director|partner)|principal", 10),
           (r"(director|head|vp|vice president).{0,20}operations|operations (manager|director|lead)|\bcoo\b", 10),
           (r"housekeeping|cleaning|turnover|guest (experience|services)|field operations", 9),
           (r"general manager", 10), (r"partner", 8), (r"property manager|portfolio|regional", 6),
           (r"director|\bvp\b|vice president", 6), (r"manager|lead|supervisor|coordinator", 4)],
    "V2": [(r"(director|head|vp|vice president).{0,20}(operations|property management)|operations (manager|director)|\bcoo\b", 10),
           (r"owner|founder|\bceo\b|president|principal|managing (director|partner)", 9),
           (r"portfolio manager|senior property manager|regional", 8),
           (r"maintenance|facilit|building operations|superintendent", 7),
           (r"property manager|general manager|partner", 7), (r"director|\bvp\b|vice president", 6),
           (r"manager|coordinator|supervisor", 3)],
    "V3": [(r"(director|head|vp|vice president).{0,20}(operations|condominium|property management)|\bcoo\b", 10),
           (r"owner|founder|\bceo\b|president|principal|broker|managing (director|partner)", 9),
           (r"senior (property|condominium|condo) manager|portfolio manager|regional", 8),
           (r"(condominium|condo|property|site|community) manager|\blcm\b|\brcm\b|general manager", 8),
           (r"director|\bvp\b|vice president|partner", 6), (r"manager|coordinator|supervisor|administrator", 3)],
}


def vertical_key(v):
    v = str(v).upper()
    return "V2" if "V2" in v or "RESIDENTIAL" in v else "V3" if "V3" in v or "CONDO" in v else "V1"


def role_points(title, vkey):
    t = re.sub(r"owner (services|relations|experience)", "client services", str(title).lower())
    if not t:
        return 2
    for pat, pts in COMMON_LOW:
        if re.search(pat, t):
            return pts
    return max([pts for pat, pts in ROLE_POINTS[vkey] if re.search(pat, t)] or [2])


# ---------------- usage / cost guard ----------------
def used_this_month(provider):
    if not os.path.exists(USAGE_FILE):
        return 0.0
    with open(USAGE_FILE) as f:
        return sum(float(r["credits"]) for r in csv.DictReader(f)
                   if r["date"].startswith(TODAY[:7]) and r["provider"] == provider)


def log_usage(provider, credits):
    new = not os.path.exists(USAGE_FILE)
    with open(USAGE_FILE, "a", newline="") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["date", "provider", "credits"])
        w.writerow([TODAY, provider, credits])


class Budget:
    def __init__(self, caps, dry):
        self.caps, self.dry, self.planned = caps, dry, {}

    def ok(self, provider, credits):
        if self.dry:
            self.planned[provider] = self.planned.get(provider, 0) + credits
            return False
        if used_this_month(provider) + credits > self.caps[provider]:
            print(f"  {provider}: monthly cap of {self.caps[provider]} credits reached, skipping.")
            return False
        return True


# ---------------- free: company website ----------------
TEAM_HINT = re.compile(r"team|about|leadership|our-people|people|staff|who-we-are|management|contact|founder|executive", re.I)
GUESS = ["/about", "/about-us", "/team", "/our-team", "/leadership", "/contact", "/contact-us"]
TITLE_RE = re.compile(r"\b(owner|co-?founder|founder|president|ceo|coo|cfo|chief [a-z]+ officer|principal|managing "
                      r"(?:director|partner)|partner|vice[- ]president|vp|director|general manager|manager|broker|"
                      r"supervisor|coordinator|administrator|superintendent|head of [a-z ]+|lead)\b", re.I)
NAME_RE = re.compile(r"^(?:(?:Mr|Ms|Mrs|Dr)\.?\s+)?([A-Z][a-zA-Z'’\-]+(?:\s+[A-Z]\.)?(?:\s+(?:de|van|von|da|di|le)\b)?"
                     r"\s+[A-Z][a-zA-Z'’\-]+)(?:\s*,?\s*(?:RCM|LCM|PCM|ACCI|CPA|MBA|CPM|ARM|CCI|P\.?Eng|B\.?A\.?)\b.*)?$")
NOT_NAME = set("""our the team contact us about meet property properties management services service inc ltd home read more
learn toronto ontario canada rental rentals cleaning condo condominium real estate group view profile book call email privacy
policy terms short term vacation airbnb host hosting company corporate housing suites welcome get started free quote why
choose leadership board directors staff office head customer client guest owner owners investor investors north york
mississauga vaughan markham scarborough richmond hill muskoka blue mountains collingwood portfolio residential commercial
apply now sign log in out new our story mission vision values careers join executive priority response business
beyond value proposition google ads referral networks included what's whats los angeles dedicated partner partners
support success quality reliable trusted full local professional premium luxury expert experts best top more why how
your my free fast easy key features benefits services pricing plans faq faqs blog news reviews testimonials""".split())


def html_to_lines(html):
    h = re.sub(r"(?is)<(script|style|noscript|svg)[^>]*>.*?</\1>", " ", html)
    h = re.sub(r"(?i)<br\s*/?>|</(p|div|h[1-6]|li|td|th|tr|section|article|figcaption|a|strong|b|span|em)>", "\n", h)
    h = unescape(re.sub(r"<[^>]+>", " ", h))
    return [re.sub(r"\s+", " ", ln).strip() for ln in h.split("\n") if ln.strip()]


def as_name(s):
    s = s.strip(" -–—|:•·")
    if len(s) > 40:
        return None
    m = NAME_RE.match(s)
    if not m:
        return None
    nm = m.group(1)
    words = [w.lower().strip(".") for w in nm.split()]
    if any(w in NOT_NAME for w in words) or TITLE_RE.search(nm):
        return None
    return nm


def people_in_page(lines, page):
    out = []
    for i, ln in enumerate(lines):
        if len(ln) > 90 or "?" in ln or not TITLE_RE.search(ln):
            continue
        # "Jane Doe (General Manager)"
        m = re.match(r"^(.{4,40}?)\s*\((.{3,70})\)$", ln)
        if m and as_name(m.group(1)) and TITLE_RE.search(m.group(2)):
            out.append((as_name(m.group(1)), m.group(2), page))
            continue
        # "Jane Doe, Operations Manager" / "Jane Doe - President" / "Jane Doe | Owner"
        parts = re.split(r"\s*[,|–—]\s*|\s+-\s+", ln, maxsplit=1)
        if len(parts) == 2 and as_name(parts[0]) and TITLE_RE.search(parts[1]):
            out.append((as_name(parts[0]), parts[1][:70], page))
            continue
        if as_name(ln):
            continue
        # name on the line just above (most team pages) or below
        for j in (i - 1, i - 2, i + 1):
            if len(ln) > 60 or len(ln.split()) > 8 or not TITLE_RE.search(" ".join(ln.split()[:5])):
                break
            if 0 <= j < len(lines) and as_name(lines[j]):
                out.append((as_name(lines[j]), ln[:70], page))
                break
    return out


def get(url):
    try:
        r = requests.get(url, headers=HEADERS, timeout=20)
        if r.status_code in (401, 403, 405, 429, 503):
            return None, "blocked"
        return (r.text, r.url) if r.status_code == 200 else (None, "")
    except Exception:
        return None, ""


def scan_site(domain):
    res = {"people": [], "emails": {}, "phones": set(), "no_solicit": False, "blocked": False, "pages": 0}
    home = "https://" + domain
    html, final = get(home)
    if html is None:
        res["blocked"] = final == "blocked"
        return res
    host = urlparse(final).netloc
    cand = []
    for href in re.findall(r'href=["\']([^"\']+)["\']', html):
        full = urljoin(final, href).split("#")[0].split("?")[0]
        if urlparse(full).netloc == host and TEAM_HINT.search(urlparse(full).path) and full not in cand:
            cand.append(full)
    cand.sort(key=lambda u: 0 if re.search(r"team|leader|people|staff|about", u, re.I) else 1)
    for g in GUESS:
        if not any(g.strip("/") in u.lower() for u in cand):
            cand.append(urljoin(final, g))
    pages = [(final, html)] + [(u, None) for u in cand if u.rstrip("/") != final.rstrip("/")][:6]
    for url, t in pages:
        if t is None:
            time.sleep(1.5)
            t, _ = get(url)
            if not t:
                continue
        res["pages"] += 1
        if NO_SOLICIT_RE.search(t):
            res["no_solicit"] = True
        res["people"] += people_in_page(html_to_lines(t), url)
        for e in emails_in(t):
            e = e.lower().rstrip(".")
            if not any(j in e for j in JUNK_EMAIL) and not e.endswith((".png", ".jpg", ".webp", ".svg")):
                res["emails"].setdefault(e, url)
        res["phones"].update(PHONE_RE.findall(t))
    return res


GENERIC_LOCAL = re.compile(r"^(info|admin|office|hello|contact|support|sales|team|bookings?|reservations?|inquir(y|ies)|"
                           r"enquir(y|ies)|service|accounts?|billing|careers|jobs|hr|leasing|rentals?|manager|management|"
                           r"reception|help|mail|noreply|no-reply|general|operations|ops|hosting|host|hosts|owners?|partners?|stays?|guests?|"
                           r"cleaning|housekeeping|maintenance|marketing|media|press|events?|webmaster|privacy|legal)$")


def email_matches(local, first, last):
    f, l = first.lower(), last.lower()
    return local in {f, f + l, f + "." + l, f + "_" + l, f[0] + l, f[0] + "." + l, f + l[0], l, l + f[0], l + "." + f}


# ---------------- paid providers ----------------
def hunter_people(domain, key):
    r = requests.get("https://api.hunter.io/v2/domain-search", timeout=30,
                     params={"domain": domain, "type": "personal", "limit": 10, "api_key": key})
    if r.status_code != 200:
        print("  Hunter said:", r.status_code, r.text[:200])
        return [], 0
    data = r.json().get("data", {})
    out = []
    for e in data.get("emails", []):
        live = [s for s in e.get("sources", []) if s.get("still_on_page")]
        out.append({"name": f"{e.get('first_name') or ''} {e.get('last_name') or ''}".strip(),
                    "title": e.get("position") or e.get("position_raw") or "", "email": e.get("value", ""),
                    "phone": e.get("phone_number") or "", "linkedin": e.get("linkedin") or "",
                    "source_url": live[0]["uri"] if live else "", "via": "Hunter",
                    "basis": "Published on a public web page (found by Hunter)" if live else
                             "Found by Hunter, no live public page"})
    return out, max(1, len(out))  # Hunter charges about 1 credit per email returned


def apollo_people(domain, key):
    r = requests.post("https://api.apollo.io/api/v1/mixed_people/api_search", timeout=30,
                      headers={"x-api-key": key, "Content-Type": "application/json", "Cache-Control": "no-cache"},
                      json={"q_organization_domains_list": [domain], "per_page": 10,
                            "person_seniorities": ["owner", "founder", "c_suite", "partner", "vp", "head", "director", "manager"]})
    if r.status_code != 200:
        print("  Apollo said:", r.status_code, r.text[:200])
        return []
    return [{"name": f"{p.get('first_name', '')} {p.get('last_name') or p.get('last_name_obfuscated', '')}".strip(),
             "title": p.get("title") or "", "email": "", "phone": "", "linkedin": "", "source_url": "",
             "via": "Apollo", "basis": "", "apollo_id": p.get("id"), "has_email": p.get("has_email")}
            for p in r.json().get("people", [])]


def apollo_reveal(person, key):
    r = requests.post("https://api.apollo.io/api/v1/people/match", timeout=30,
                      headers={"x-api-key": key, "Content-Type": "application/json", "Cache-Control": "no-cache"},
                      json={"id": person["apollo_id"]})
    if r.status_code != 200:
        print("  Apollo reveal said:", r.status_code, r.text[:200])
        return
    p = r.json().get("person") or {}
    person["name"] = p.get("name") or person["name"]
    person["email"] = p.get("email") or ""
    person["linkedin"] = p.get("linkedin_url") or ""
    person["basis"] = "From Apollo database (not shown as published)" if person["email"] else ""


def lusha_phone(person, domain, key):
    first, _, last = person["name"].partition(" ")
    r = requests.get("https://api.lusha.com/v2/person", timeout=30, headers={"api_key": key},
                     params={"firstName": first, "lastName": last, "companyDomain": domain})
    if r.status_code != 200:
        print("  Lusha said:", r.status_code, r.text[:200])
        return
    d = r.json()
    d = (d.get("contact") or {}).get("data") or d.get("data") or d
    phones = d.get("phoneNumbers") or []
    if phones:
        person["phone"] = phones[0].get("number") or phones[0].get("internationalNumber") or ""
        person["phone_type"] = (phones[0].get("phoneType") or "direct") + " (Lusha)"


def hunter_verify(email, key):
    r = requests.get("https://api.hunter.io/v2/email-verifier", timeout=40, params={"email": email, "api_key": key})
    return r.json().get("data", {}).get("status", "unknown") if r.status_code == 200 else "unknown"


# ---------------- input ----------------
def pick(cols, *names):
    for n in names:
        if n in cols:
            return cols[n]
    return None


def load_companies(path):
    d = pd.read_csv(path, dtype=str).fillna("")
    cols = {c.lower().strip(): c for c in d.columns}
    c_name = pick(cols, "account name", "company", "company_raw", "name", "account")
    c_dom = pick(cols, "domain", "website", "url")
    c_mail = pick(cols, "email", "published email")
    c_vert = pick(cols, "vertical")
    c_id = pick(cols, "account id")
    c_contact = pick(cols, "contact name")
    c_phone = pick(cols, "phone")
    c_src = pick(cols, "source url")
    rows = []
    for _, r in d.iterrows():
        dom = (r[c_dom] if c_dom else "").lower().strip()
        dom = re.sub(r"^https?://", "", dom).replace("www.", "").split("/")[0]
        mail = (r[c_mail] if c_mail else "").lower().strip()
        if not dom and "@" in mail and not mail.split("@")[1].startswith(FREEMAIL):
            dom = mail.split("@")[1]
        rows.append({"id": r[c_id] if c_id else "", "name": r[c_name] if c_name else dom, "domain": dom,
                     "vertical": r[c_vert] if c_vert else "", "generic_email": mail,
                     "has_contact": bool(c_contact and r[c_contact].strip()),
                     "company_phone": r[c_phone] if c_phone else "", "source_url": r[c_src] if c_src else ""})
    return [x for x in rows if x["name"] or x["domain"]]


def load_dnc(path):
    if not path:
        return set(), set(), set()
    d = pd.read_csv(path, dtype=str).fillna("")
    emails, domains, names = set(), set(), set()
    for c in d.columns:
        for v in d[c]:
            v = v.strip().lower()
            if EMAIL_RE.fullmatch(v):
                emails.add(v)
            elif re.fullmatch(r"[a-z0-9-]+(\.[a-z0-9-]+)+", v):
                domains.add(v.replace("www.", ""))
            elif c.lower() in ("company or name", "account name", "name", "company") and v:
                names.add(norm_name(v))
    return emails, domains, names


# ---------------- Lead Tracker "Contacts" tab ----------------
CONTACT_COLS = ["Contact ID", "Account ID", "Account name (auto)", "First name", "Last name", "Title", "Role type",
                "Email", "Email basis", "Email source URL", "Captured on", "Email check", "Phone", "LinkedIn URL",
                "Personal line", "Personal line source", "Priority", "Outreach status", "Emails sent (engine)",
                "Last email (engine)", "Next email due (engine)", "Template (engine)", "Engine note", "Sourced by", "Notes"]


def role_type(title):
    t = str(title).lower()
    if re.search(r"\bowner\b(?! (services|relations|experience))|founder|\bceo\b|president|principal|managing (director|partner)|broker", t) and not re.search(r"former|past ", t):
        return "Owner"
    if re.search(r"operations|\bcoo\b|housekeeping|facilit|maintenance|general manager", t):
        return "Operations"
    if re.search(r"condo", t):
        return "Condo manager"
    if re.search(r"property manager|portfolio", t):
        return "Property manager"
    return "Other"


def tracker_basis(p, domain):
    b = p.get("basis", "")
    if not p.get("email"):
        return ""
    if b.startswith("Published") and p.get("source_url"):
        return "Published on company website" if domain in urlparse(p["source_url"]).netloc else "Published on public profile"
    return "Found by tool (not published)"


def check_label(status):
    return {"valid": "Valid", "invalid": "Invalid", "accept_all": "Risky", "webmail": "Risky", "unknown": "Risky",
            "disposable": "Invalid"}.get(status, "Not checked")


# ---------------- main ----------------
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("companies", help="CSV of companies (Lead Tracker Accounts export or a results CSV)")
    ap.add_argument("--dnc", help="Do Not Contact tab exported as CSV")
    ap.add_argument("--limit", type=int, default=0, help="only the first N companies")
    ap.add_argument("--only-missing", action="store_true", help="skip rows that already have a Contact name")
    ap.add_argument("--no-website", action="store_true", help="skip the free website step")
    ap.add_argument("--apollo-reveal", action="store_true", help="unlock the top person's email in Apollo (1 credit each)")
    ap.add_argument("--lusha-phones", action="store_true", help="get the top person's direct phone from Lusha (~10 credits each)")
    ap.add_argument("--verify", action="store_true", help="check the chosen email with Hunter (0.5 credit each)")
    ap.add_argument("--dry-run", action="store_true", help="free steps run, paid steps only counted")
    ap.add_argument("--cap-hunter", type=float, default=float(os.environ.get("CAP_HUNTER", 45)),
                    help="monthly Hunter credit cap (default 45 = free plan; set to your plan, e.g. 1900)")
    ap.add_argument("--cap-apollo", type=float, default=float(os.environ.get("CAP_APOLLO", 70)))
    ap.add_argument("--cap-lusha", type=float, default=float(os.environ.get("CAP_LUSHA", 35)))
    a = ap.parse_args()

    keys = {k: os.environ.get(f"{k.upper()}_API_KEY", "") for k in ("hunter", "apollo", "lusha")}
    print("Paid tools switched on:", ", ".join(k for k, v in keys.items() if v) or "none (free sources only)")
    budget = Budget({"hunter": a.cap_hunter, "apollo": a.cap_apollo, "lusha": a.cap_lusha}, a.dry_run)
    dnc_emails, dnc_domains, dnc_names = load_dnc(a.dnc)

    comps = load_companies(a.companies)
    if a.only_missing:
        comps = [c for c in comps if not c["has_contact"]]
    if a.limit:
        comps = comps[:a.limit]
    print(f"{len(comps)} companies to work on.")

    summary, everyone, contacts = [], [], []
    for i, c in enumerate(comps, 1):
        vkey = vertical_key(c["vertical"])
        print(f"[{i}/{len(comps)}] {c['name'][:45]:45} {c['domain'] or '(no website)'}")
        base = {"Account ID": c["id"], "Account name": c["name"], "Domain": c["domain"], "Vertical": c["vertical"]}
        if c["domain"] in dnc_domains or norm_name(c["name"]) in dnc_names:
            summary.append({**base, "Notes": "On Do Not Contact list: skipped."})
            continue
        if not c["domain"]:
            summary.append({**base, "Next step": "Find the company website first (Google the name), add it to Domain, re-run",
                            "Notes": "No website or business email on file."})
            continue

        people, site = [], {"emails": {}, "no_solicit": False, "blocked": False, "phones": set(), "pages": 0}
        if not a.no_website:
            site = scan_site(c["domain"])
            for nm, title, page in site["people"]:
                people.append({"name": nm, "title": title, "email": "", "phone": "", "linkedin": "",
                               "source_url": page, "via": "Company website", "basis": ""})
        # match personal emails on the site to names, or keep them as first-name-only contacts
        for e, page in site["emails"].items():
            local, dom = e.split("@")
            if dom.replace("www.", "") != c["domain"] or GENERIC_LOCAL.match(local):
                continue
            hit = next((p for p in people if len(p["name"].split()) >= 2 and
                        email_matches(re.sub(r"[^a-z.]", "", local), p["name"].split()[0], p["name"].split()[-1])), None)
            if hit:
                hit.update(email=e, basis="Published on company website", source_url=page)
            elif re.fullmatch(r"[a-z]{3,12}", local):
                people.append({"name": local.capitalize() + " (first name from email)", "title": "", "email": e,
                               "phone": "", "linkedin": "", "source_url": page, "via": "Company website",
                               "basis": "Published on company website"})

        # a personal email already on the company list (e.g. from the CMRAO directory) counts as a contact
        ge = c["generic_email"]
        if "@" in ge and ge.split("@")[1] == c["domain"] and not GENERIC_LOCAL.match(ge.split("@")[0]) \
                and ge not in {p["email"] for p in people} and c["source_url"]:
            local = ge.split("@")[0]
            people.append({"name": local.split(".")[0].capitalize() + " (first name from email)", "title": "",
                           "email": ge, "phone": "", "linkedin": "", "source_url": c["source_url"],
                           "via": "Company list", "basis": "Published on public directory (company list Source URL)"})

        if keys["hunter"] and budget.ok("hunter", 10):
            hp, used = hunter_people(c["domain"], keys["hunter"])
            log_usage("hunter", used)
            people += hp
        if keys["apollo"]:
            people += apollo_people(c["domain"], keys["apollo"])  # search is free in Apollo

        # merge duplicates by name
        merged = {}
        for p in people:
            k = norm_name(p["name"].split(" (")[0])
            if k in merged:
                m = merged[k]
                for f in ("title", "email", "phone", "linkedin", "source_url", "basis", "apollo_id"):
                    if not m.get(f) and p.get(f):
                        m[f] = p[f]
                m["via"] = m["via"] if p["via"] in m["via"] else m["via"] + " + " + p["via"]
            else:
                merged[k] = dict(p)
        people = [p for p in merged.values() if p["email"].lower() not in dnc_emails]
        big_team = len(people) >= 6  # bigger firm: operations people decide vendors, not the CEO
        for p in people:
            p["points"] = role_points(p["title"], vkey) + (2 if p["email"] else 0)
            if big_team and re.search(r"operations|\bcoo\b|housekeeping|facilit|maintenance", p["title"], re.I):
                p["points"] += 1
        people.sort(key=lambda p: -p["points"])

        top = people[0] if people else None
        if top and a.apollo_reveal and keys["apollo"] and not top["email"] and top.get("apollo_id") and budget.ok("apollo", 1):
            apollo_reveal(top, keys["apollo"])
            log_usage("apollo", 1)
        if top and a.lusha_phones and keys["lusha"] and " " in top["name"] and "(" not in top["name"] \
                and budget.ok("lusha", 10):
            lusha_phone(top, c["domain"], keys["lusha"])
            log_usage("lusha", 10)
        verify = ""
        if top and top["email"] and a.verify and keys["hunter"] and budget.ok("hunter", 0.5):
            verify = hunter_verify(top["email"], keys["hunter"])
            log_usage("hunter", 0.5)

        for p in people:
            everyone.append({**base, "Contact name": p["name"], "Role": p["title"], "Fit points": p["points"],
                             "Email": p["email"], "Email basis": p["basis"], "Phone": p.get("phone", ""),
                             "LinkedIn (view by hand only)": p.get("linkedin", ""), "Source URL": p["source_url"],
                             "Found via": p["via"]})

        # rows for the Lead Tracker Contacts tab: top 3 people + one published generic inbox
        generic = [(e, pg) for e, pg in site["emails"].items()
                   if e.split("@")[1].replace("www.", "") == c["domain"] and GENERIC_LOCAL.match(e.split("@")[0])]
        generic.sort(key=lambda x: 0 if "contact" in x[1].lower() else 1)
        crow = []
        for p in people[:3]:
            nm = p["name"].split(" (")[0].strip()
            guessed = "(first name" in p["name"]
            first, _, last = nm.partition(" ") if not guessed else ("", "", "")
            basis = tracker_basis(p, c["domain"])
            crow.append({"Account ID": c["id"], "First name": first, "Last name": last, "Title": p["title"],
                         "Role type": role_type(p["title"]), "Email": p["email"], "Email basis": basis,
                         "Email source URL": p["source_url"] if basis.startswith("Published") else
                                              (p["via"] if basis.startswith("Found by tool") else ""),
                         "Captured on": TODAY, "Email check": check_label(verify) if p is top else "Not checked",
                         "Phone": p.get("phone", ""), "LinkedIn URL": p.get("linkedin", ""), "Outreach status": "New",
                         "Sourced by": "decision_makers.py: " + p["via"],
                         "Notes": (f"Name not published; the email suggests '{nm}'. Greet by role, not name. " if guessed else "") +
                                  ("Name/title seen at " + p["source_url"] + ". " if p["source_url"] and not basis else "") +
                                  ("SITE HAS A NO-SOLICITATION NOTE: do not email. " if site["no_solicit"] else "") +
                                  ("No email: call or write to the company inbox naming this person." if not p["email"] else "")})
        if generic:
            e, pg = generic[0]
            crow.append({"Account ID": c["id"], "First name": "", "Last name": "", "Title": "", "Role type": "Generic inbox",
                         "Email": e, "Email basis": "Published on company website", "Email source URL": pg,
                         "Captured on": TODAY, "Email check": "Not checked", "Outreach status": "New",
                         "Sourced by": "decision_makers.py: Company website",
                         "Notes": ("Fallback inbox. Address the email to " + people[0]["name"].split(" (")[0] + ". ")
                                  if people and " " in people[0]["name"] else "Fallback inbox."})
        elif c["generic_email"] and c["generic_email"].split("@")[-1] == c["domain"] and \
                GENERIC_LOCAL.match(c["generic_email"].split("@")[0]) and \
                c["generic_email"] not in {r["Email"] for r in crow}:
            crow.append({"Account ID": c["id"], "Role type": "Generic inbox", "Email": c["generic_email"],
                         "Captured on": TODAY, "Email check": "Not checked", "Outreach status": "New",
                         "Sourced by": "Company list", "Notes": "Inbox from the company list; add the page it is published on."})
        if site["no_solicit"]:
            crow = [dict(r, Email="", **{"Email basis": "", "Email source URL": ""}) for r in crow if r["Role type"] != "Generic inbox"]
        # priority: emailable named people first, then the inbox, then call-only people
        emailable = lambda r: r["Email basis"].startswith("Published") and r.get("Email check") != "Invalid"
        crow.sort(key=lambda r: 0 if emailable(r) and r["Role type"] != "Generic inbox" else 1 if emailable(r) else 2)
        for n, r in enumerate(crow, 1):
            r["Priority"] = n
        contacts += crow

        notes = []
        if site["blocked"]:
            notes.append("Website refuses scripts: open the team page by hand.")
        if site["no_solicit"]:
            notes.append("SITE HAS A NO-SOLICITATION NOTE: phone or referral only.")
        if not people:
            summary.append({**base, "Next step": "Call the main line and ask who handles cleaning vendors",
                            "Phone": c["company_phone"], "Phone type": "Business line" if c["company_phone"] else "",
                            "Notes": " ".join(notes + ["No named person found on the site" +
                                                       (" or in paid tools." if any(keys.values()) else ".")])})
            continue

        published = top["email"] and top["basis"].startswith("Published")
        if site["no_solicit"]:
            ok = "No: no-solicitation note"
        elif verify == "invalid":
            ok = "No: email failed verification"
        elif published:
            ok = "Yes: published at Source URL (check the page once)"
        elif top["email"]:
            ok = "Yes: tool-found (Piyush approved 2026-12-10); source logged as " + top["via"]
        else:
            ok = "No email: call, or write to the company inbox addressed to this person"
        if verify:
            notes.append(f"Email check: {verify}.")
        if top.get("linkedin"):
            notes.append(f"LinkedIn (look by hand, no automated messages): {top['linkedin']}.")
        backups = "; ".join(f"{p['name']} ({p['title'] or 'title unknown'})" for p in people[1:3])
        phone = top.get("phone") or c["company_phone"] or (sorted(site["phones"])[0] if site["phones"] else "")
        summary.append({**base, "Contact name": top["name"], "Role": top["title"],
                        "Email": top["email"] if published or ok.startswith("Yes: tool-found") else "",
                        "Email basis": top["basis"], "Phone": phone,
                        "Phone type": top.get("phone_type") or ("Direct (" + top["via"] + ")" if top.get("phone") else
                                                                 "Business line" if phone else ""),
                        "Contact source URL": top["source_url"], "Found via": top["via"], "OK to cold email?": ok,
                        "Backup contacts": backups, "Generic inbox": c["generic_email"],
                        "Next step": "Draft first touch for approval" if ok.startswith("Yes") else
                                     "Call business line and ask for " + top["name"].split(" (")[0],
                        "Notes": " ".join(notes)})

    cols = ["Account ID", "Account name", "Domain", "Vertical", "Contact name", "Role", "Email", "Email basis", "Phone",
            "Phone type", "Contact source URL", "Found via", "OK to cold email?", "Backup contacts", "Generic inbox",
            "Next step", "Notes"]
    out = os.path.join(HERE if not os.path.dirname(a.companies) else os.path.dirname(os.path.abspath(a.companies)),
                       f"decision_makers_{TODAY}.csv")
    pd.DataFrame(summary, columns=cols).to_csv(out, index=False)
    pd.DataFrame(everyone).to_csv(out.replace("decision_makers_", "people_found_"), index=False)
    pd.DataFrame(contacts, columns=CONTACT_COLS).to_csv(out.replace("decision_makers_", "contacts_for_tracker_"), index=False)
    named = sum(1 for s in summary if s.get("Contact name"))
    okc = sum(1 for s in summary if str(s.get("OK to cold email?", "")).startswith("Yes"))
    print(f"\nSaved {out}\n  {named} of {len(summary)} companies have a named contact; {okc} are OK to cold email.")
    if a.dry_run and budget.planned:
        print("  Dry run. Paid credits this would use:", budget.planned)


if __name__ == "__main__":
    main()
