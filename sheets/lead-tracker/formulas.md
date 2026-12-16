# Lead Tracker formula columns

These columns are filled by one ARRAYFORMULA in row 2 (or row 1 when the formula also writes the header).
Never type or paste into them; scripts and Claude must skip them too.
Copied from the live Lead Tracker on 2026-12-16.

## Accounts

| Col | Header | Formula (cell) |
|---|---|---|
| R | Units pts (auto) | R2: `=ARRAYFORMULA(IF(LEN(A2:A),IF(E2:E>=20,35,IF(E2:E>=10,28,IF(E2:E>=3,18,6))),))` |
| W | Score (auto) | W2: `=ARRAYFORMULA(IF(LEN(A2:A),R2:R+S2:S+T2:T+U2:U+V2:V,))` |
| AE | Source group (auto) | AE2: `=ARRAYFORMULA(IF(LEN(A2:A),IFS(REGEXMATCH(LOWER(G2:G),"referral\|introduc"),"Referral",REGEXMATCH(LOWER(G2:G),"inbound\|contact form\|called us\|emailed us"),"Inbound",REGEXMATCH(LOWER(G2:G),"inside airbnb"),"Inside Airbnb",REGEXMATCH(LOWER(G2:G),"rentsafeto"),"RentSafeTO",REGEXMATCH(LOWER(G2:G),"cmrao"),"CMRAO directory",REGEXMATCH(LOWER(G2:G),"registry\|licence"),"STR licence registries",REGEXMATCH(LOWER(G2:G),"google maps\|places"),"Google Maps",TRUE,"Web research"),))` |
| AF | First touch (auto) | AF2: `=ARRAYFORMULA(IF(LEN(A2:A),IFERROR(VLOOKUP(A2:A,QUERY(Touches!A2:G,"select B, min(A) where B is not null and A is not null group by B label min(A) ''",0),2,FALSE),""),))` |
| AG | First reply (auto) | as AF, with `and G starts with 'Replied'` |
| AH | Meeting booked (auto) | as AF, with `and G = 'Meeting booked'` |
| AI | Quote sent (auto) | as AF, with `and G = 'Quote sent'` |
| AJ | Won (auto) | as AF, with `and G = 'Won'` |
| AK | Lost (auto) | as AF, with `and G = 'Lost'` |
| AL | Last touch (auto) | as AF, with `max(A)` instead of `min(A)` |
| AM | Days since last touch (auto) | AM2: `=ARRAYFORMULA(IF(LEN(A2:A),IF(AL2:AL="","",TODAY()-AL2:AL),))` |
| AN | Latest outcome (auto) | AN2: `=ARRAYFORMULA(IF(LEN(A2:A),IFERROR(VLOOKUP(A2:A,SORT({Touches!B2:B,Touches!G2:G},Touches!A2:A,FALSE,ROW(Touches!A2:A),FALSE),2,FALSE),""),))` |
| AO | Attention flag (auto) | AO2: `=ARRAYFORMULA(IF(LEN(A2:A),IF(REGEXMATCH(X2:X&"","Client\|Lost\|DNC"),"",IF(REGEXMATCH(AN2:AN&"","^Replied"),"Reply waiting",IF((AI2:AI<>"")*(AJ2:AJ="")*(AK2:AK="")*(IFERROR(TODAY()-AI2:AI,0)>7),"Quote open 7+ days",IF((AA2:AA<>"")*(IFERROR(AA2:AA+0,99999)<TODAY()),"Next step overdue",IF(REGEXMATCH(X2:X&"","Prospect\|Deal")*(IFERROR(AM2:AM+0,0)>7),"Gone quiet 7+ days",""))))),))` |

(`\|` in this table is a plain `|` in the sheet.)

## Contacts

| Col | Header | Formula |
|---|---|---|
| C | Account name (auto) | C2: `=ARRAYFORMULA(IF(B2:B="","",IFERROR(VLOOKUP(B2:B,Accounts!A:B,2,FALSE),"(no such account)")))` |
| S to W | engine columns | Not formulas, but written only by the outreach engine. Do not edit by hand. |

## Touches

| Col | Header | Formula |
|---|---|---|
| C | Account name (auto) | C2: `=ARRAYFORMULA(IF(LEN(B2:B),IFERROR(VLOOKUP(B2:B,Accounts!A:B,2,FALSE),"Not in Accounts"),))` |

## Clients

| Col | Header | Formula |
|---|---|---|
| B | Client name (auto) | B2: `=ARRAYFORMULA(IF(LEN(A2:A),IFERROR(VLOOKUP(A2:A,Accounts!A:B,2,FALSE),"Not in Accounts"),))` |
| C | Vertical (auto) | C2: `=ARRAYFORMULA(IF(LEN(A2:A),IFERROR(VLOOKUP(A2:A,{Accounts!A:A,Accounts!AC:AC},2,FALSE),""),))` |
| I | Monthly revenue (auto) | I2: `=ARRAYFORMULA(IF(LEN(A2:A),IFERROR(G2:G*H2:H,""),))` |
| K | Days since last clean (auto) | K2: `=ARRAYFORMULA(IF(LEN(A2:A),IF(J2:J="","",TODAY()-J2:J),))` |
| S | Health (auto) | S2: `=ARRAYFORMULA(IF(LEN(A2:A),IF(P2:P="Churned","Churned",IF(P2:P="Paused","Paused: check in",IF((J2:J<>"")*(IFERROR(K2:K+0,0)>30),"At risk: no clean in 30+ days",IF(IFERROR(L2:L+0,0)>=2,"At risk: 2+ complaints",IF((M2:M="")*(D2:D<>"")*(IFERROR(TODAY()-D2:D,0)>=21),"Ask for review","Healthy"))))),))` |

## Referral Partners (formulas in row 1, they write the header too)

| Col | Formula |
|---|---|
| U | `={"Score (auto)";ARRAYFORMULA(IF(A2:A="","",N(P2:P)+N(Q2:Q)+N(R2:R)+N(S2:S)+N(T2:T)))}` |
| AB | `={"Intros to Arrow (auto)";ARRAYFORMULA(IF(A2:A="","",COUNTIFS(Referrals!C2:C,A2:A,Referrals!E2:E,"To Arrow")))}` |
| AC | `={"Intros from Arrow (auto)";ARRAYFORMULA(IF(A2:A="","",COUNTIFS(Referrals!C2:C,A2:A,Referrals!E2:E,"From Arrow")))}` |
| AD | `={"Clients won (auto)";ARRAYFORMULA(IF(A2:A="","",COUNTIFS(Referrals!C2:C,A2:A,Referrals!E2:E,"To Arrow",Referrals!H2:H,"Client")))}` |
| AE | `={"Properties signed (auto)";ARRAYFORMULA(IF(A2:A="","",SUMIFS(Referrals!I2:I,Referrals!C2:C,A2:A,Referrals!E2:E,"To Arrow",Referrals!H2:H,"Client")))}` |
| AF | `={"Est. monthly revenue CAD (auto)";ARRAYFORMULA(IF(A2:A="","",SUMIFS(Referrals!K2:K,Referrals!C2:C,A2:A,Referrals!E2:E,"To Arrow",Referrals!H2:H,"Client")))}` |
| AG | `={"Rewards unpaid CAD (auto)";ARRAYFORMULA(IF(A2:A="","",SUMIFS(Referrals!M2:M,Referrals!C2:C,A2:A,Referrals!O2:O,"")))}` |

## Referrals

| Col | Formula |
|---|---|
| D | D1: `={"Partner name (auto)";ARRAYFORMULA(IF(C2:C="","",IFERROR(VLOOKUP(C2:C,'Referral Partners'!A2:B,2,FALSE),"Unknown Partner ID")))}` |
| P | Thank-you sent: a checkbox (TRUE/FALSE). |

## Dashboard tab (pipeline counts)

- A3:C11 Status / Accounts / Est. units: A4:A10 = `=Lists!B2` .. `=Lists!B8`; B = `=COUNTIF(Accounts!$X$2:$X,$A4)`; C = `=SUMIF(Accounts!$X$2:$X,$A4,Accounts!$E$2:$E)`; row 11 totals.
- A13:D22 Channel / Touches / Replies and meetings / Response rate: A14:A22 = `=Lists!C2` .. `=Lists!C10`; B = `=COUNTIF(Touches!$D$2:$D,$A14)`; C = `=COUNTIFS(Touches!$D$2:$D,$A14,Touches!$G$2:$G,"Replied*")+COUNTIFS(Touches!$D$2:$D,$A14,Touches!$G$2:$G,"Meeting booked")`; D = `=IF(B14=0,0,C14/B14)`.
- A25:C30 Tier / Accounts / Average score: A26:A30 = `=Lists!A2` .. `=Lists!A6`; B = `=COUNTIF(Accounts!$D$2:$D,$A26)`; C = `=IFERROR(AVERAGEIF(Accounts!$D$2:$D,$A26,Accounts!$W$2:$W),0)`.

## Command Center tab (daily to-do and insights)

Only the layout is recorded here (rows 1 to 60 were read; rows 61+ hold "by lead source" A69:A76,
"time between steps" A91:A95 and client totals B100:B101, which the insight formulas use).
H1 = `=TODAY()-WEEKDAY(TODAY(),3)` (Monday of this week).

1. **Act on this now** (rows 6 to 16): counts of Accounts AO flags (`=COUNTIF(Accounts!AO2:AO,"Reply waiting")` and the other flags),
   Clients S health (`At risk*`, `Paused*`, `Ask for review`), Outreach Queue status (`=COUNTIF('Outreach Queue'!O12:O,"Needs approval")`, `"Held"`),
   and leads with no email (`=SUMPRODUCT((Accounts!A2:A<>"")*(Accounts!X2:X="Lead")*(Accounts!L2:L="")*(COUNTIF(Contacts!B2:B,Accounts!A2:A)=0))`).
2. **Key insights** (rows 19 to 23): LET formulas that name the biggest funnel drop-off, best vertical, best lead source, slowest step, and a pipeline sentence.
3. **This week vs last week** (rows 25 to 32): `=COUNTIFS(Accounts!I2:I,">="&$H$1)` style counts on Accounts I, AF, AG, AH, AI, AJ and Touches A.
4. **Funnel** (rows 35 to 44): Sourced, Contacted (AF), Replied (AG), Meeting (AH), Quote (AI), Won (AJ), Lost (AK), Active clients; targets 5%, 30%, 70%, 35% (assumptions).
5. **By vertical** (rows 47 to 51) and 6. **By area** (rows 54 onward): `=COUNTIFS(Accounts!AC2:AC,"V1 STR/MTR managers",Accounts!AF2:AF,">0")` style rows per vertical and per Area.

Note: the Outreach Queue counts start at row 12 (`O12:O`), so Queue rows 2 to 11 (the first live batch) are not counted. Check whether that is intended.
