-- Solutions: 08 Strings & dates  (database: sql_strings_dates)
\c sql_strings_dates

-- 1
SELECT contact_id, TRIM(full_name) FROM raw_contacts;
-- 2
SELECT contact_id, INITCAP(regexp_replace(TRIM(full_name), '\s+', ' ', 'g')) AS name FROM raw_contacts;
-- 3
SELECT contact_id, LOWER(TRIM(email)) AS email FROM raw_contacts;
-- 4
SELECT contact_id, SPLIT_PART(LOWER(TRIM(email)), '@', 2) AS domain FROM raw_contacts;
-- 5
SELECT SPLIT_PART(LOWER(TRIM(email)), '@', 2) AS domain, COUNT(*) FROM raw_contacts GROUP BY 1;
-- 6
SELECT contact_id, phone, RIGHT(regexp_replace(phone, '\D', '', 'g'), 10) AS phone10 FROM raw_contacts;
-- 7
SELECT contact_id,
       '+91 ' || SUBSTRING(p FROM 1 FOR 5) || ' ' || SUBSTRING(p FROM 6) AS pretty_phone
FROM (SELECT contact_id, RIGHT(regexp_replace(phone, '\D', '', 'g'), 10) AS p FROM raw_contacts) t;
-- 8
SELECT INITCAP(TRIM(city)) AS city, COUNT(*) FROM raw_contacts GROUP BY 1 ORDER BY 2 DESC;
-- 9
SELECT SPLIT_PART(n, ' ', 1) AS first_name, SPLIT_PART(n, ' ', 2) AS last_name
FROM (SELECT INITCAP(regexp_replace(TRIM(full_name), '\s+', ' ', 'g')) AS n FROM raw_contacts) t;
-- 10
SELECT n, LEFT(SPLIT_PART(n, ' ', 1), 1) || LEFT(SPLIT_PART(n, ' ', 2), 1) AS initials
FROM (SELECT INITCAP(regexp_replace(TRIM(full_name), '\s+', ' ', 'g')) AS n FROM raw_contacts) t;
-- 11
SELECT contact_id, tags FROM raw_contacts WHERE 'vip' = ANY (string_to_array(tags, ','));
-- 12
SELECT tag, COUNT(*) FROM raw_contacts, unnest(string_to_array(tags, ',')) AS tag
WHERE tag <> '' GROUP BY tag ORDER BY 2 DESC;
-- 13
SELECT contact_id, signup_text,
       CASE WHEN signup_text ~ '^\d{4}-\d{2}-\d{2}$' THEN TO_DATE(signup_text, 'YYYY-MM-DD')
            ELSE TO_DATE(signup_text, 'DD/MM/YYYY') END AS signup_date
FROM raw_contacts;
-- 14
CREATE OR REPLACE VIEW contacts AS
SELECT contact_id,
       INITCAP(regexp_replace(TRIM(full_name), '\s+', ' ', 'g')) AS full_name,
       LOWER(TRIM(email)) AS email,
       RIGHT(regexp_replace(phone, '\D', '', 'g'), 10) AS phone,
       INITCAP(TRIM(city)) AS city,
       CASE WHEN signup_text ~ '^\d{4}-\d{2}-\d{2}$' THEN TO_DATE(signup_text, 'YYYY-MM-DD')
            ELSE TO_DATE(signup_text, 'DD/MM/YYYY') END AS signup_date,
       array_remove(string_to_array(tags, ','), '') AS tags
FROM raw_contacts;
SELECT * FROM contacts;

-- 15
SELECT DATE_TRUNC('month', login_at)::date AS month, COUNT(*) FROM logins GROUP BY 1 ORDER BY 1;
-- 16
SELECT TO_CHAR(login_at, 'Dy') AS dow, COUNT(*)
FROM logins GROUP BY EXTRACT(ISODOW FROM login_at), 1 ORDER BY EXTRACT(ISODOW FROM login_at);
-- 17
SELECT EXTRACT(HOUR FROM login_at AT TIME ZONE 'Asia/Kolkata') AS ist_hour, COUNT(*)
FROM logins GROUP BY 1 ORDER BY 2 DESC LIMIT 1;
SELECT EXTRACT(HOUR FROM login_at AT TIME ZONE 'America/New_York') AS ny_hour, COUNT(*)
FROM logins GROUP BY 1 ORDER BY 2 DESC LIMIT 1;
-- 18
SELECT device, date_trunc('second', AVG(session_seconds) * INTERVAL '1 second') AS avg_session
FROM logins WHERE success GROUP BY device;
-- 19
SELECT c.full_name, MIN(l.login_at) AS first_login, MAX(l.login_at) AS last_login,
       MAX(l.login_at)::date - MIN(l.login_at)::date AS days_between
FROM logins l JOIN contacts c USING (contact_id)
GROUP BY c.contact_id, c.full_name ORDER BY days_between DESC;
-- 20
SELECT c.contact_id, c.full_name, MAX(l.login_at) AS last_login
FROM contacts c LEFT JOIN logins l USING (contact_id)
GROUP BY c.contact_id, c.full_name
HAVING MAX(l.login_at) IS NULL
    OR MAX(l.login_at) < (SELECT MAX(login_at) FROM logins) - INTERVAL '30 days';
-- 21
SELECT subscription_id, started_on, ended_on,
       COALESCE(ended_on, CURRENT_DATE) - started_on AS days,
       AGE(COALESCE(ended_on, CURRENT_DATE), started_on) AS length
FROM subscriptions;
-- 22
SELECT * FROM subscriptions
WHERE started_on <= DATE '2024-06-15' AND (ended_on IS NULL OR ended_on >= DATE '2024-06-15');
-- 23
SELECT m::date AS month, COALESCE(SUM(s.monthly_fee), 0) AS mrr
FROM generate_series(DATE '2024-01-01', DATE '2024-12-01', INTERVAL '1 month') m
LEFT JOIN subscriptions s
       ON s.started_on <= m AND (s.ended_on IS NULL OR s.ended_on >= m)
GROUP BY m ORDER BY m;
-- 24
SELECT device, ROUND(100.0 * COUNT(*) FILTER (WHERE NOT success) / COUNT(*), 1) AS fail_pct
FROM logins GROUP BY device;
-- 25
SELECT DISTINCT a.contact_id
FROM logins a JOIN logins b
  ON a.contact_id = b.contact_id AND a.login_id < b.login_id
 AND NOT a.success AND NOT b.success
 AND ABS(EXTRACT(EPOCH FROM b.login_at - a.login_at)) <= 3600;
