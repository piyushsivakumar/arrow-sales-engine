# Arrow sending setup (accounts, aliases, domains)

No passwords or keys belong in this repo. This file only says which accounts exist.

| What | Value |
|---|---|
| Business name in every email | Arrow Janitor Service |
| Main domain (website, never used for cold email) | arrowjanitorservice.com |
| Outreach (lookalike) domain | getarrowjanitorservice.com (Cloudflare DNS, Google Workspace secondary domain; SPF, DKIM, DMARC pass) |
| Outreach mailbox (the engine runs as this account) | sales@getarrowjanitorservice.com |
| Send-as aliases on that mailbox | piyush@, kiran@, sujan@ (getarrowjanitorservice.com) |
| Senders used by the engine | Piyush Sivakumar <piyush@...>, Kirandeep Manimaran <kiran@...> |
| Workspace admin | info@arrowjanitorservice.com |
| CASL mailing address in the footer | 155 Sundew Dr, Barrie, ON L4N 9M9 (published on arrowjanitorservice.com) |
| Website link in the footer | arrowjanitorservice.com |

Each sender alias must be added in the sales@ Gmail under Settings > Accounts > Send mail as,
or the engine holds that sender's rows.

Volume: never more than 40 emails a day in total from the one mailbox (both aliases share it). First emails and follow-ups each have their own ramp; see `email-rules.md`.
