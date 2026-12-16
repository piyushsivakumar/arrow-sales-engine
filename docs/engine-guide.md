# Outreach engine: how it works

Based on the Drive doc "Outreach Engine Guide" v1.5 (2026-12-11), updated for v1.6.1 and this repo.
Arrow-specific values (senders, areas, templates) are in `config/`.

## In one paragraph

The engine lives inside the Lead Tracker Google Sheet as six extra tabs (Outreach Queue, Outreach Dashboard,
Email Templates, Email Log, Outreach Settings, Outreach Guide) plus an Apps Script that runs as the outreach mailbox
on the lookalike domain. Every 5 minutes it picks up new contacts from the Lead Tracker, builds each first email from
that vertical's template plus per-lead tokens, and waits for a person to approve it. Approved emails go out a few at a
time across the day (30 to 40 a day at most, with a warm-up ramp), followed by up to two follow-ups in the same thread.
A reply, an opt-out or a bounce stops the sequence at once, and a person takes over. Every email is logged in the
Email Log, the Lead Tracker Touches tab and the contact's row.

## How data flows

1. **Accounts** (one row per company) is filled by lead sourcing: ID, name, domain, Vertical, Area, Score, Hook, Status.
2. **Contacts** (one row per person or company inbox) is filled by decision-maker sourcing. New rows get Outreach status = New.
3. **Import** (every 30 minutes). For each New contact, best Priority first, the engine checks: the account exists,
   has a Vertical and is at Lead or Contacted; no other contact at that company is in a sequence; not on Do Not Contact;
   email not marked Invalid; an allowed Email basis with its source. Pass: added to the Outreach Queue (contact = Queued).
   Fail: contact = Held or Do not email, with the reason in Engine note.
4. **Queue.** Shows the finished email. A person (or Claude, see `prompts/write-first-emails.md`) fills Observation,
   Subject hook and Pain bridge, reads the preview and types Y.
5. **Send.** The engine writes an Email Log row, a Touches row and updates the contact row.

### Pipeline stages

| Event | Contact Outreach status | Account Status | Account Next step |
|---|---|---|---|
| Email 1 sent | In sequence | Lead becomes Contacted | Call business line, 2 business days later |
| Reply | Replied | Unchanged: a person sets Prospect, Lost, etc. | REPLY from name: answer it (today) |
| Opt-out reply | Unsubscribed, email added to Do Not Contact | Unchanged | Do not email again |
| Hard bounce | Bounced, Email check = Invalid | Unchanged | Find another contact |
| 3 emails, no reply | Finished; next contact at the company can start | Stays Contacted | Call, or add another contact |
| Account moved to Prospect, Deal, Client, Lost or DNC | Sequence stops | (a person did this) | |

The engine never moves an account to Prospect, Deal, Client or Lost.

## Rules built into the code

- Sends only from the mailbox whose domain matches Settings > Sending domain, never from the main business domain.
- Daily cap (never above 40), warm-up ramp; follow-ups go first; weekdays inside the send window; holiday skip dates.
- Plain text, word limit (90), at most one link. Footer: sender, company name, website, mailing address, opt-out line.
- One email per company and per domain per day; one person per company in a sequence; verticals take turns;
  denser areas and higher scores first.
- Too many hard bounces (3 in a day, or 5%) pause first emails and send an alert.
- No LinkedIn and no calls are automated.

## Daily routine (about 15 minutes)

- Outreach Queue: fill tokens for new rows, read previews, approve.
- Outreach inbox, label Arrow/Replied/<name>: answer your own replies, then set the account Status.
- Lead Tracker Next step: make the calls it lists.
- Outreach Dashboard: sent today, held reasons, reply rate by vertical, template and area.
