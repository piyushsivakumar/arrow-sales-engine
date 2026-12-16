"""
Toronto rental property managers from City of Toronto open data (V2 vertical).

What it does, in plain words:
  1. Downloads the City's Apartment Building Registration list (RentSafeTO):
     every rental building with 3+ storeys and 10+ units, with its property
     management company, unit count, ward and postal code.
  2. Downloads the City's Apartment Building Evaluations (inspection scores),
     including a 0-3 "building cleanliness" score per building (we flag 0 or 1).
  3. Cleans up company names (CAPREIT vs "CAPREIT LP" etc.) and groups
     buildings by management company.
  4. Keeps companies whose total units fit our V2 target (50 to 500 by default),
     skips social housing (TCHC etc.), tags each with its hot-spot Area and
     counts how many of its buildings scored low on cleanliness (a pitch hook).
  5. Writes rentsafeto_v2_managers_<date>.csv (one row per company) and
     rentsafeto_v2_buildings_<date>.csv (one row per building, for the hook).

No contact details come from this data. Next step: find each company's
website (Google Maps script by name, or by hand), then run
maps_and_websites.py --websites-only to collect published emails.

Run:  python3 rentsafeto_property_managers.py            (50-500 units)
      python3 rentsafeto_property_managers.py --min-units 30 --max-units 800
"""
import argparse, io, re, urllib.request
from datetime import date
import pandas as pd

CKAN = "https://ckan0.cf.opendata.inter.prod-toronto.ca/datastore/dump/"
REGISTRATION = "3ad76a8c-0518-4df2-b94e-8c747d62f8c1"
EVALUATION = "244f7a02-da5c-425b-b55f-fbdd133dd732"
UA = {"User-Agent": "research-script/1.0"}

# Toronto postal areas (FSA) -> our hot-spot areas (Current Targeting Decisions v1)
DOWNTOWN = {"M5V", "M5J", "M5B", "M5A", "M5C", "M5E", "M5G", "M5H", "M5K", "M5L", "M5S", "M5T", "M5X",
            "M4Y", "M4X", "M6J", "M6K", "M5R", "M4W", "M6G", "M5W"}
NORTH_YORK = {"M2N", "M2M", "M2K", "M2J", "M2L", "M2H", "M2P", "M2R", "M3A", "M3B", "M3C", "M3H", "M3J",
              "M3K", "M3L", "M3M", "M3N", "M4A", "M5M", "M5N", "M6A", "M6B", "M6L", "M9L", "M9M", "M4N", "M4P", "M4R", "M4S"}
SCARBOROUGH = {"M1B", "M1C", "M1E", "M1G", "M1H", "M1J", "M1K", "M1L", "M1M", "M1N", "M1P", "M1R",
               "M1S", "M1T", "M1V", "M1W", "M1X"}
# Large landlords / REITs: mostly in-house cleaning and far above 500 doors overall,
# even when one name variant in Toronto's list looks small. Skipped on purpose.
BIG = re.compile(r"MORGUARD|CAPREIT|CANADIAN APARTMENT|STARLIGHT|MINTO|GREENWIN|AKELIUS|HAZELVIEW|REALSTAR|MEDALLION|"
                 r"HOMESTEAD|TIMBERCREEK|MAINSTREET|KILLAM|BOARDWALK|QUADREAL|GWL|BENTALL|TRIDEL|DREAM |SKYLINE|"
                 r"PARKVIEW|BRIARLANE|METCAP|SHIPLAKE|PINEDALE|PRIMARY PROPERTIES|EAST SIDE|TRANSGLOBE|CAPSTONE", re.I)
SKIP = re.compile(r"TORONTO COMMUNITY HOUSING|^TCH|TCHC|HOUSING CO-?OP|CO-?OPERATIVE|NON[- ]PROFIT|CITY OF TORONTO", re.I)


def area_for(pcode):
    fsa = str(pcode).upper().replace(" ", "")[:3]
    return ("Downtown Toronto" if fsa in DOWNTOWN else "North York" if fsa in NORTH_YORK
            else "Scarborough" if fsa in SCARBOROUGH else "Toronto, outside hot spots")


def clean_name(s):
    s = str(s).upper().strip()
    if s in ("", "NAN", "NONE", "N/A", "NA", "SELF", "SELF MANAGED", "OWNER"):
        return ""
    s = re.sub(r"[.,]", " ", s)
    s = re.sub(r"\b(INC|INCORPORATED|LTD|LIMITED|CORP|CORPORATION|CO|LP|LLP|ULC|THE)\b", " ", s)
    s = re.sub(r"\b(PROPERTY|PROPERTIES|MANAGEMENT|MGMT|SERVICES|RENTAL|RENTALS|REALTY|GROUP|HOLDINGS|CANADA)\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def load(resource):
    raw = urllib.request.urlopen(urllib.request.Request(CKAN + resource, headers=UA), timeout=180).read()
    return pd.read_csv(io.BytesIO(raw), low_memory=False)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--min-units", type=int, default=50)
    ap.add_argument("--max-units", type=int, default=500)
    ap.add_argument("--outdir", default=".")
    a = ap.parse_args()

    reg = load(REGISTRATION)
    ev = load(EVALUATION)
    print(f"Registration: {len(reg)} buildings. Evaluations: {len(ev)} rows.")

    reg = reg[reg["PROPERTY_TYPE"].astype(str).str.upper() == "PRIVATE"].copy()
    reg["company_raw"] = reg["PROP_MANAGEMENT_COMPANY_NAME"].fillna("").astype(str).str.strip()
    reg = reg[~reg["company_raw"].str.contains(SKIP) & ~reg["company_raw"].str.contains(BIG)]
    reg["key"] = reg["company_raw"].map(clean_name)
    reg = reg[reg["key"] != ""]
    reg["units"] = pd.to_numeric(reg["CONFIRMED_UNITS"], errors="coerce").fillna(0).astype(int)
    reg["area"] = reg["PCODE"].map(area_for)

    # latest evaluation per building (RSN), cleanliness 0-3
    ev = ev.rename(columns={"RSN": "RSN_E"})
    ev["clean"] = pd.to_numeric(ev["BUILDING CLEANLINESS"], errors="coerce")
    ev["score"] = pd.to_numeric(ev["CURRENT BUILDING EVAL SCORE"], errors="coerce")
    ev = ev.sort_values("EVALUATION COMPLETED ON").groupby("RSN_E").tail(1)[["RSN_E", "clean", "score"]]
    reg = reg.merge(ev, left_on="RSN", right_on="RSN_E", how="left")
    reg["low_clean"] = reg["clean"] <= 1  # 0 or 1 out of 3 = poor cleanliness

    def best_name(s):
        return s.value_counts().index[0].title()

    g = reg.groupby("key").agg(
        company=("company_raw", best_name), buildings=("RSN", "count"), units=("units", "sum"),
        low_clean_buildings=("low_clean", "sum"), avg_eval_score=("score", "mean"),
        areas=("area", lambda s: "; ".join(f"{k} ({v})" for k, v in s.value_counts().items())),
        main_area=("area", lambda s: s.value_counts().index[0]),
        wards=("WARD", lambda s: ", ".join(sorted({str(int(x)) for x in s.dropna()}))),
    ).reset_index()
    total = len(g)
    g = g[(g.units >= a.min_units) & (g.units <= a.max_units)]
    g = g[g.main_area != "Toronto, outside hot spots"].copy()
    g["avg_eval_score"] = g["avg_eval_score"].round(0)
    g["Notes"] = g.company.map(lambda c: "Numbered company: likely the owner; check who manages it." if re.match(r"^\d{5,}", c) else "")
    g["Vertical"] = "V2 Residential rental PMs"
    g["Source"] = "City of Toronto Apartment Building Registration (RentSafeTO open data)"
    g["Source URL"] = "https://open.toronto.ca/dataset/apartment-building-registration/"
    g["Hook"] = g.apply(lambda r: f"{int(r.low_clean_buildings)} of your {r.buildings} Toronto buildings scored 1 or 0 out of 3 on cleanliness in City inspections"
                        if r.low_clean_buildings else "", axis=1)
    g = g.sort_values(["low_clean_buildings", "units"], ascending=False).drop(columns="key")
    today = date.today().isoformat()
    out = f"{a.outdir}/rentsafeto_v2_managers_{today}.csv"
    g.to_csv(out, index=False)
    b = reg[reg["key"].isin(set(reg[reg["company_raw"].map(clean_name).isin(g.company.str.upper().map(clean_name))]["key"]))]
    b[["company_raw", "SITE_ADDRESS", "PCODE", "area", "WARD", "units", "clean", "score", "YEAR_BUILT"]].to_csv(
        f"{a.outdir}/rentsafeto_v2_buildings_{today}.csv", index=False)
    print(f"{total} management companies in total; {len(g)} manage {a.min_units}-{a.max_units} units with most buildings in our hot spots.")
    print(f"{int((g.low_clean_buildings > 0).sum())} of them have at least one building with a low cleanliness score.")
    print(g.groupby("main_area").size().to_string())
    print("Saved", out)


if __name__ == "__main__":
    main()
