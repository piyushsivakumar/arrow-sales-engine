"""
Inside Airbnb host finder for Arrow Janitorial Services.

What it does, in plain words:
  1. Downloads the latest public Airbnb snapshot for a city from insideairbnb.com
     (listings + reviews). Default city: Toronto.
  2. Keeps only "Entire home/apt" listings that had at least one review in the
     last 12 months (so we ignore dead listings).
  3. Groups listings by host, so a manager with 40 listings becomes ONE lead.
  4. Flags buying signals ("triggers"):
       - cleanliness score under 4.8 on any listing
       - guest reviews in the last 90 days mentioning dirty / hair / stain / smell / not clean
       - new listings (first review in the last 60 days)
       - growth since last month's run (if a previous output file exists)
  5. Guesses the tier: 1-MTR = 5+ homes with 28+ night minimums (mid-term operator),
     1-PM = 10+ homes or a company with 5+, 2 = other 3-9 homes, 3 = 1-2 homes.
  6. Scores each host with the 100-point rubric from the Sourcing Methodology doc.
     Contact and Warm points stay 0 here: Inside Airbnb has NO emails or phones.
     Contacts must be found later on the company's own website (CASL-safe).
  7. Writes a CSV, best leads first.

How to run (Mac Terminal):
    pip3 install pandas
    python3 inside_airbnb_hosts.py                    # Toronto, hosts with 3+ homes
    python3 inside_airbnb_hosts.py --city ottawa --min-homes 5
    python3 inside_airbnb_hosts.py --previous last_month.csv   # to spot growth

Data licence: Inside Airbnb data is CC BY 4.0. Use it for research and targeting,
not for messaging hosts through Airbnb (Airbnb's terms forbid that).
"""
import argparse, re, sys, os
from datetime import datetime, timedelta
import urllib.request
import pandas as pd

CITIES = {"toronto": "canada/on/toronto", "ottawa": "canada/on/ottawa"}
CLEAN_WORDS = r"\b(?:dirty|hair|hairs|stain|stains|stained|smell|smelly|smelled|not clean|unclean|dusty|filthy|crumbs)\b"
COMPANY_NAME = r"\b(?:inc|ltd|corp|stays?|suites?|propert(?:y|ies)|management|rentals?|homes|living|group|hospitality|realty|residences?|hosting|apartments|furnished|lofts|bnb|vacations?)\b"
COMPANY_ABOUT = r"\b(?:our team|we manage|management company|property management|corporate (?:housing|rentals?)|co-?host(?:ing)?|furnished (?:suites|rentals))\b"
UA = {"User-Agent": "Mozilla/5.0 (lead-research script)"}


def latest_snapshot_url(city_path):
    html = urllib.request.urlopen(urllib.request.Request("https://insideairbnb.com/get-the-data/", headers=UA), timeout=60).read().decode("utf-8", "ignore")
    dates = sorted(set(re.findall(rf"https://data.insideairbnb.com/{city_path}/(\d{{4}}-\d{{2}}-\d{{2}})/data/listings.csv.gz", html)))
    if not dates:
        sys.exit(f"No snapshot found for {city_path}")
    return f"https://data.insideairbnb.com/{city_path}/{dates[-1]}/data", dates[-1]


def download(url, dest):
    if not os.path.exists(dest):
        print("Downloading", url)
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=600) as r, open(dest, "wb") as f:
            f.write(r.read())
    return dest


def units_points(n):
    return 35 if n >= 20 else 28 if n >= 10 else 18 if n >= 3 else 6


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--city", default="toronto", choices=CITIES)
    ap.add_argument("--min-homes", type=int, default=3)
    ap.add_argument("--data-dir", default="iab_data")
    ap.add_argument("--previous", help="last run's CSV, to detect growth")
    ap.add_argument("--out", default=None)
    a = ap.parse_args()

    base, snap = latest_snapshot_url(CITIES[a.city])
    os.makedirs(a.data_dir, exist_ok=True)
    lp = download(f"{base}/listings.csv.gz", f"{a.data_dir}/{a.city}_{snap}_listings.csv.gz")
    rp = download(f"{base}/reviews.csv.gz", f"{a.data_dir}/{a.city}_{snap}_reviews.csv.gz")
    snap_date = datetime.strptime(snap, "%Y-%m-%d")

    L = pd.read_csv(lp, low_memory=False)
    L = L[(L.room_type == "Entire home/apt") & (L.number_of_reviews_ltm.fillna(0) >= 1)].copy()
    L["first_review"] = pd.to_datetime(L.first_review, errors="coerce")

    # Review complaints in the last 90 days, counted per listing
    R = pd.read_csv(rp, usecols=["listing_id", "date", "comments"], low_memory=False)
    R["date"] = pd.to_datetime(R.date, errors="coerce")
    R = R[(R.date >= snap_date - timedelta(days=90)) & R.listing_id.isin(L.id)]
    R["hit"] = R.comments.fillna("").str.lower().str.contains(CLEAN_WORDS, regex=True)
    complaints = R.groupby("listing_id").hit.sum()
    L["complaints_90d"] = L.id.map(complaints).fillna(0).astype(int)

    # Zone density: neighbourhoods ranked by active entire-home count
    nb_rank = L.neighbourhood_cleansed.value_counts().rank(ascending=False, method="min")

    rows = []
    for hid, g in L.groupby("host_id"):
        n = len(g)
        if n < a.min_homes:
            continue
        name = str(g.host_name.iloc[0])
        about = str(g.host_about.iloc[0]) if pd.notna(g.host_about.iloc[0]) else ""
        companyish = bool(re.search(COMPANY_NAME, name.lower()) or re.search(COMPANY_ABOUT, about.lower()))
        median_min_nights = g.minimum_nights.median()
        low_clean = int((g.review_scores_cleanliness < 4.8).sum())
        new60 = int((g.first_review >= snap_date - timedelta(days=60)).sum())
        compl = int(g.complaints_90d.sum())
        top_nbs = g.neighbourhood_cleansed.value_counts()
        best_rank = nb_rank[top_nbs.index].min()

        if median_min_nights >= 28 and n >= 5:
            tier = "1-MTR"
        elif n >= 10 or (companyish and n >= 5):
            tier = "1-PM"
        elif n >= 3:
            tier = "2"
        else:
            tier = "3"

        triggers = []
        if low_clean: triggers.append(f"{low_clean} listing(s) cleanliness <4.8")
        if compl: triggers.append(f"{compl} cleaning complaint(s) in 90d reviews")
        if new60: triggers.append(f"{new60} new listing(s) in 60d")
        trig_pts = min(20, (8 if low_clean else 0) + min(8, compl * 3) + (6 if new60 else 0))
        zone_pts = 15 if best_rank <= 10 else 10 if best_rank <= 25 else 5

        rows.append({
            "host_id": hid, "host_name": name, "company_like": companyish, "tier": tier,
            "active_entire_homes": n, "all_listings_incl_rooms": int(g.calculated_host_listings_count.fillna(0).max()),
            "neighbourhoods": "; ".join(top_nbs.index[:4]),
            "median_min_nights": median_min_nights,
            "avg_cleanliness": round(g.review_scores_cleanliness.mean(), 2),
            "min_cleanliness": g.review_scores_cleanliness.min(),
            "cleaning_complaints_90d": compl, "new_listings_60d": new60,
            "superhost": g.host_is_superhost.iloc[0] == "t",
            "host_since": g.host_since.iloc[0], "host_url": g.host_url.iloc[0],
            "sample_listing": g.listing_url.iloc[0], "host_about": about[:300].replace("\n", " "),
            "triggers": "; ".join(triggers), "units_pts": units_points(n),
            "zone_pts": zone_pts, "trigger_pts": trig_pts,
        })

    out = pd.DataFrame(rows)
    if a.previous and os.path.exists(a.previous):
        prev = pd.read_csv(a.previous)[["host_id", "active_entire_homes"]].rename(columns={"active_entire_homes": "prev"})
        out = out.merge(prev, on="host_id", how="left")
        grew = out.active_entire_homes - out.prev.fillna(0)
        out.loc[grew >= 2, "triggers"] += "; grew by " + grew.astype(int).astype(str) + " since last run"
        out.loc[grew >= 2, "trigger_pts"] = (out.trigger_pts + 6).clip(upper=20)
    out["score_without_contact"] = out.units_pts + out.zone_pts + out.trigger_pts
    out["source"] = f"Inside Airbnb {a.city.title()} {snap}"
    out = out.sort_values(["score_without_contact", "active_entire_homes"], ascending=False)
    path = a.out or f"inside_airbnb_{a.city}_{snap}_hosts.csv"
    out.to_csv(path, index=False)
    print(f"{len(out)} hosts with {a.min_homes}+ active entire homes -> {path}")
    print(out.tier.value_counts().to_string())


if __name__ == "__main__":
    main()
