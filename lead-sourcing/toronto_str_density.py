"""
Toronto short-term rental density map for Arrow Janitorial Services.

What it does, in plain words:
  Downloads the City of Toronto's public list of registered short-term rentals
  (Toronto Open Data, free, updated by the city) and counts them by
  postal area (first 3 characters, e.g. M5V), by ward and by building.
  The busiest areas become our "service zones": the Zone points (0-15) in the
  Lead Tracker score come from this file.

  It does NOT give owner names. The addresses are people's homes, so use this
  only for mapping, routes and building-level campaigns (condo managers,
  lobby flyers where allowed), never for knocking on individual units.

How to run (Mac Terminal):
    pip3 install pandas
    python3 toronto_str_density.py
Outputs: str_density_by_fsa.csv, str_density_by_ward.csv, str_top_buildings.csv
"""
import io, urllib.request
import pandas as pd

URL = "https://ckan0.cf.opendata.inter.prod-toronto.ca/datastore/dump/f4659cc1-8985-4e4a-a702-ae24352271e0"


def main():
    raw = urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"}), timeout=120).read()
    d = pd.read_csv(io.BytesIO(raw))
    d["fsa"] = d.postal_code.astype(str).str.upper().str[:3]
    fsa = d.groupby("fsa").size().sort_values(ascending=False).rename("registrations").reset_index()
    fsa["rank"] = range(1, len(fsa) + 1)
    fsa["zone_pts"] = fsa["rank"].map(lambda r: 15 if r <= 10 else 10 if r <= 25 else 5)
    fsa.to_csv("str_density_by_fsa.csv", index=False)
    d.groupby(["ward_number", "ward_name"]).size().sort_values(ascending=False).rename("registrations").reset_index().to_csv("str_density_by_ward.csv", index=False)
    b = d.groupby(["address", "fsa"]).size().sort_values(ascending=False).rename("registrations").reset_index()
    b.head(50).to_csv("str_top_buildings.csv", index=False)
    print(f"{len(d)} registrations. Top postal areas:")
    print(fsa.head(10).to_string(index=False))
    print("\nTop buildings:")
    print(b.head(10).to_string(index=False))


if __name__ == "__main__":
    main()
