# 08 · Strings, Dates & Times

**Database:** `sql_strings_dates`  
**Tables:** `raw_contacts` (40 messy rows), `logins` (200), `subscriptions` (40)  
**Topics:** TRIM, UPPER/LOWER/INITCAP, LENGTH, SUBSTRING, POSITION, SPLIT_PART, REPLACE, CONCAT, LPAD, regex (`~`, `regexp_replace`, `regexp_matches`), `string_to_array`/`unnest`, TO_DATE/TO_CHAR, DATE_TRUNC, EXTRACT, AGE, INTERVAL, time zones, `generate_series` over dates

## Cleaning text (raw_contacts)
1. Show names with extra spaces removed at both ends (`TRIM`).
2. Also collapse repeated inner spaces to one (`regexp_replace(..., '\s+', ' ', 'g')`) and title-case it (`INITCAP`).
3. Clean emails: trimmed + lower-case.
4. Extract each email's **domain** (part after `@`).
5. Count contacts per email domain.
6. Normalise phones to just 10 digits (strip everything that's not a digit, then keep the last 10).
7. Format the clean phone as `+91 98765 43210`.
8. Clean the `city` column and count contacts per city.
9. First name and last name as separate columns (`SPLIT_PART`).
10. Initials, e.g. "Vicky Kaushal" → "VK".
11. Contacts whose tags include `vip` (careful: don't match `'vipx'` — think about `string_to_array` + `ANY`).
12. One row per (contact, tag) using `unnest(string_to_array(tags, ','))`, then count each tag.
13. **Parse** `signup_text` into a real DATE — it's in two formats (`YYYY-MM-DD` and `DD/MM/YYYY`). Hint: `CASE` + `TO_DATE`.
14. Build a clean view `contacts` with all the cleaned columns from 1–13.

## Dates & times (logins, subscriptions)
15. Logins per month (`DATE_TRUNC('month', login_at)`).
16. Logins per day of week (Mon … Sun) — use `TO_CHAR(login_at, 'Dy')` and order correctly (`EXTRACT(ISODOW …)`).
17. Busiest hour of the day **in India time** (`login_at AT TIME ZONE 'Asia/Kolkata'`). Then the same in `'America/New_York'`.
18. Average session length per device, displayed as an interval (`make_interval(secs => ...)`, or `* INTERVAL '1 second'`).
19. Each contact's first and most recent login, and the number of days between them.
20. Contacts who haven't logged in during the last 30 days **of the data** (use `MAX(login_at)` as "today").
21. Subscription length in days and in months (`AGE(ended_on, started_on)`); active ones count up to today.
22. Subscriptions that were active on **2024-06-15**.
23. Monthly recurring revenue (MRR) for every month of 2024: sum of `monthly_fee` of subscriptions active that month (`generate_series` of months + join on date range).
24. Failed login rate per device, as a percentage.
25. Contacts with two **failed** logins within 1 hour of each other (self-join or `LAG`).

Answers: [`solutions.sql`](solutions.sql)
