# Prompt: load sourcing results into the Lead Tracker

Input: a CSV from `lead-sourcing/` (leads_for_tracker_<date>.csv, enrich_for_tracker_<date>.csv,
contacts_for_tracker_<date>.csv, or a registry result). Layouts: `sheets/lead-tracker/`.

## Accounts

1. Read the current Accounts and Do Not Contact tabs.
2. Skip a row if its domain, email or normalised company name is already in Accounts, or matches Do Not Contact
   (exact email, `@domain`, bare domain, or company name).
3. Give each new row the next Account ID (ACC-0001 style, no gaps reused).
4. Set Vertical and Area from the CSV. Set Owner from the area-owner map in `config/targeting.md`
   (or leave blank so the engine decides). Status = Lead.
5. Write only columns A:Q, S:V and X:AD. **Never write R, W or AE:AO** (formulas).
6. Write dates (Captured on) as plain text YYYY-MM-DD so Sheets does not turn them into numbers.

## Contacts

1. Every new contact needs an Account ID that exists in Accounts.
2. Give the next Contact ID (CON-0001 style). Outreach status = New.
3. Email basis must be one of: Published on company website, Published on public profile (both need the page URL in
   Email source URL), Found by tool (not published) (name the tool), Given to us directly, Existing client,
   Referral introduction. Never use a guessed address.
4. **Never write column C or S:W.**

## After loading

Add one row to Sourcing Log (date, source or tool, kind, vertical, area, who ran it, counts, cost in CAD).
Report: rows added, rows skipped and why, and any rows that need a person to look ("Check" matches).
