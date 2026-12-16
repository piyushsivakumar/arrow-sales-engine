# Prompt: weekly lead sourcing run

Scripts and full how-to: `lead-sourcing/README.md`. Targets: `config/sourcing.json` and `config/targeting.md`.

1. Download Lead Tracker Accounts and Do Not Contact as CSV (accounts.csv, dnc.csv) into `lead-sourcing/`
   (they are git-ignored; never commit them).
2. Pick this week's run from the Monday rotation in `lead-sourcing/README.md`.
3. Always run with `--dry-run` first and check the paid search count against the monthly budget
   (places_usage.csv; stop well under Google's free 1,000 a month).
4. Run it for real, then `decision_makers.py` on the new companies.
5. Load the results with `prompts/load-leads-into-tracker.md` and log the run in Sourcing Log.
6. Never work around a site that refuses automated access (403/429, bot checks). Note it and move on.
