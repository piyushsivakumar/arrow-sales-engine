"""
Cottage-country short-term rental licence registries (V1 vertical, cottage areas).

What it does, in plain words:
  Several towns publish their licensed short-term rentals on public ArcGIS maps.
  This script reads those map layers directly (the same data the public map shows),
  then:
    1. counts licensed rentals per town (where the work is), and
    2. groups rentals by the listed responsible person / property manager.
       Anyone listed on 3 or more licences is a MANAGER lead; 1 or 2 licences is an OWNER-HOST lead
       (Piyush, 2026-12-16: owner-hosts still need turnover cleans, so they get texts too).
       Use --min-properties 3 to keep managers only.
  Each text says the number came from the town's short-term rental list. Only the published phone and
  name are kept; emails in the registry are not saved.

Towns covered (Current Targeting Decisions v1 cottage areas):
  Blue Mountains/Collingwood: Town of the Blue Mountains, Town of Collingwood
  Muskoka: Huntsville, Bracebridge, Gravenhurst, Township of Muskoka Lakes
  (Lake Simcoe towns do not publish a machine-readable list yet; see README.)

Outputs:
  cottage_str_counts_<date>.csv     licences per town and status
  cottage_str_managers_<date>.csv   responsible people by town with Segment (Manager / Owner-host), phone and the
                                    licence numbers as proof (Source URL = the town's map)
Run:  python3 cottage_str_registries.py   (add --min-properties 3 for managers only)
"""
import argparse, json, re, time, urllib.parse, urllib.request
from collections import defaultdict
from datetime import date
import pandas as pd

UA = {"User-Agent": "research-script/1.0"}

# town, area, layer URL, public map URL, field names
LAYERS = [
    dict(town="The Blue Mountains", area="Blue Mountains/Collingwood",
         url="https://gis.thebluemountains.ca/arcgis/rest/services/Public/Legal_ShortTermAccomodations/MapServer/1",
         map="https://thebluemountains.maps.arcgis.com/apps/webappviewer/index.html?id=328ec3b2e7a24a5ab69c1367be62da90",
         status="Status", licence="PermitNumber", address="FullAddress", contact="ContactName", phone="ContactNo"),
    dict(town="Collingwood", area="Blue Mountains/Collingwood",
         url="https://maps2.simcoe.ca/arcgis/rest/services/Collingwood/STA_Web_Layer/MapServer/2",
         map="https://gisportal.simcoe.ca/arcgis/apps/dashboards/d4617a54cd724c399fd15a3551315267",
         status="Status", licence="LicNum", address="Address", contact="RespPersName", phone="RespPersPhone"),
    dict(town="Huntsville", area="Muskoka",
         url="https://services1.arcgis.com/5Av2OaC0epjp7wD3/arcgis/rest/services/STR_-_Tracking_Sheet_-_GIS_DATA_v5_CSV_view/FeatureServer/0",
         map="https://www.huntsville.ca/business-development-environment/business-licensing-and-permits/short-term-rental-licensing/",
         status="Permit_Status", licence="Permit_number", address="Property_Address", contact="Property_Manager", phone="Property_Manager_Contact"),
    dict(town="Bracebridge", area="Muskoka",
         url="https://maps.muskoka.on.ca/gisserver/rest/services/Hosted/Bracebridge_STRA_(Public)/FeatureServer/0",
         map="https://www.bracebridge.ca/town-services/short-term-rental-accommodations-stra/",
         status=None, licence="licence_num", address="stra_address", contact="resp_person", phone=None),
    dict(town="Gravenhurst", area="Muskoka",
         url="https://maps.muskoka.on.ca/gisserver/rest/services/Hosted/Gravenhurst_Short_term_Rental_Accommodations_(Public)/FeatureServer/0",
         map="https://muskoka.maps.arcgis.com/apps/instant/sidebar/index.html?appid=ef346db4cc184a51b1b7bdcb38b754fc",
         status="permit_status", licence="permit_number", address="property_address", contact=None, phone=None),
    dict(town="Muskoka Lakes", area="Muskoka",
         url="https://utility.arcgis.com/usrsvcs/servers/60b1273767794777a277082bc0343c0e/rest/services/Hosted/Muskoka_Lakes_Short_term_Rental_Accommodations_Public/FeatureServer/1",
         map="https://www.muskokalakes.ca/township-hall/by-law-enforcement/short-term-rental-accommodations/",
         status="status", licence="licence_num", address="stra_address", contact=None, phone=None),
]
ACTIVE = re.compile(r"issued|approved|active", re.I)
COMPANY_WORDS = re.compile(r"\b(inc|ltd|corp|management|rentals?|property|properties|valet|hosting|stays?|"
                           r"vacations?|cottages?|realty|group|services|concierge|contact centre|chalets?)\b", re.I)


def fetch_all(url):
    rows, offset = [], 0
    while True:
        q = urllib.parse.urlencode({"where": "1=1", "outFields": "*", "returnGeometry": "false", "f": "json",
                                    "resultOffset": offset, "resultRecordCount": 1000})
        j = json.load(urllib.request.urlopen(urllib.request.Request(f"{url}/query?{q}", headers=UA), timeout=90))
        if "error" in j:
            raise RuntimeError(j["error"])
        feats = [f["attributes"] for f in j.get("features", [])]
        rows += feats
        if not feats or not j.get("exceededTransferLimit"):
            return rows
        offset += len(feats)
        time.sleep(1)


def norm(s):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", str(s or "").lower())).strip()


def digits(s):
    d = re.sub(r"\D", "", str(s or ""))
    return d[-10:] if len(d) >= 10 else ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--min-properties", type=int, default=1)
    ap.add_argument("--include-expired", action="store_true")
    ap.add_argument("--outdir", default=".")
    a = ap.parse_args()
    today = date.today().isoformat()
    counts, managers = [], []
    for L in LAYERS:
        try:
            rows = fetch_all(L["url"])
        except Exception as e:
            print(f"{L['town']:20} FAILED: {e}")
            counts.append({"Town": L["town"], "Area": L["area"], "Licences": "error", "Active": "", "Map": L["map"]})
            continue
        if L["status"] and not a.include_expired:
            active = [r for r in rows if ACTIVE.search(str(r.get(L["status"]) or ""))]
        else:
            active = rows
        counts.append({"Town": L["town"], "Area": L["area"], "Licences": len(rows), "Active": len(active), "Map": L["map"]})
        print(f"{L['town']:20} {len(rows):4} licences, {len(active):4} active", end="")
        if not L["contact"]:
            print("  (no manager names published)")
            continue
        # Group by phone, and merge groups that share a normalized name (same manager, several phones).
        groups, name_key = defaultdict(list), {}
        for r in active:
            name = (r.get(L["contact"]) or "").strip()
            ph = digits(r.get(L["phone"])) if L["phone"] else ""
            nk = norm(name)
            key = name_key.get(nk) or ph or nk
            if not key:
                continue
            if nk and nk not in name_key:
                name_key[nk] = key
            groups[key].append(r)
        n = 0
        for key, rs in groups.items():
            if len(rs) < a.min_properties:
                continue  # below the --min-properties cut: dropped, never saved
            names = pd.Series([(r.get(L["contact"]) or "").strip() for r in rs]).value_counts()
            name = names.index[0]
            managers.append({
                "Account name": name.title() if name.isupper() else name, "Town": L["town"], "Area": L["area"],
                "Licences": len(rs), "Segment": "Manager" if len(rs) >= 3 else "Owner-host", "Phone": digits(rs[0].get(L["phone"])) if L["phone"] else "",
                "Looks like a company": bool(COMPANY_WORDS.search(name)),
                "Licence numbers": "; ".join(str(r.get(L["licence"])) for r in rs[:15]),
                "Vertical": "V1 STR/MTR managers", "Source": f"{L['town']} short-term rental licence registry (public map)",
                "Source URL": L["map"], "Captured on": today})
            n += 1
        print(f", {n} people with {a.min_properties}+ licences")
    pd.DataFrame(counts).to_csv(f"{a.outdir}/cottage_str_counts_{today}.csv", index=False)
    m = pd.DataFrame(managers)
    if len(m):
        m = m.sort_values(["Looks like a company", "Licences"], ascending=False)
    m.to_csv(f"{a.outdir}/cottage_str_managers_{today}.csv", index=False)
    print(f"Saved {len(m)} people to cottage_str_managers_{today}.csv")


if __name__ == "__main__":
    main()
