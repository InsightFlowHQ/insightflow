-- Module 08: Text & date/time functions (cleaning messy data, regex, intervals, time zones)
-- Database: sql_strings_dates
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP DATABASE IF EXISTS sql_strings_dates WITH (FORCE);
CREATE DATABASE sql_strings_dates;
\c sql_strings_dates
SET client_min_messages = warning;

-- Contacts imported from a spreadsheet: inconsistent casing, spaces, phone formats...
CREATE TABLE raw_contacts (
    contact_id   SERIAL PRIMARY KEY,
    full_name    TEXT,
    email        TEXT,
    phone        TEXT,
    city         TEXT,
    signup_text  TEXT,      -- dates typed by hand, in two formats
    tags         TEXT       -- comma separated
);
INSERT INTO raw_contacts (full_name, email, phone, city, signup_text, tags)
SELECT CASE n % 4 WHEN 0 THEN upper(name)
                  WHEN 1 THEN '  ' || lower(name) || ' '
                  WHEN 2 THEN name
                  ELSE replace(name, ' ', '   ') END,
       CASE n % 3 WHEN 0 THEN upper(split_part(name, ' ', 1)) || '.' || split_part(name, ' ', 2) || '@Example.COM'
                  WHEN 1 THEN ' ' || lower(split_part(name, ' ', 1)) || '@example.com '
                  ELSE lower(split_part(name, ' ', 1) || '_' || split_part(name, ' ', 2)) || '@gmail.com' END,
       CASE n % 5 WHEN 0 THEN '+91-' || d
                  WHEN 1 THEN '(' || substr(d, 1, 3) || ') ' || substr(d, 4, 3) || '-' || substr(d, 7)
                  WHEN 2 THEN d
                  WHEN 3 THEN substr(d, 1, 5) || ' ' || substr(d, 6)
                  ELSE '0' || d END,
       CASE n % 3 WHEN 0 THEN upper(c) WHEN 1 THEN lower(c) ELSE ' ' || c || ' ' END,
       CASE WHEN n % 2 = 0 THEN to_char(DATE '2023-01-01' + (n * 17)::int, 'YYYY-MM-DD')
                           ELSE to_char(DATE '2023-01-01' + (n * 17)::int, 'DD/MM/YYYY') END,
       (ARRAY['vip,newsletter','newsletter','vip','beta,newsletter,vip','', 'beta'])[1 + n % 6]
FROM unnest(ARRAY[
 'Aditya Roy','Bhumi Pednekar','Chitrangda Singh','Dino Morea','Emraan Hashmi','Freida Pinto','Gulshan Devaiah','Huma Qureshi',
 'Irrfan Khan','Jim Sarbh','Kalki Koechlin','Lisa Ray','Mithila Palkar','Nawaz Siddiqui','Onir Dhar','Parvathy Thiruvothu',
 'Rajkummar Rao','Shefali Shah','Tillotama Shome','Utkarsh Ambudkar','Vicky Kaushal','Wamiqa Gabbi','Yami Gautam','Zakir Khan',
 'Ayushmann Khurrana','Barun Sobti','Chunky Pandey','Divya Dutta','Ekavali Khanna','Fatima Sana','Girija Oak','Harshvardhan Rane',
 'Isha Talwar','Jaideep Ahlawat','Konkona Sharma','Lara Dutta','Mona Singh','Neeraj Kabi','Pankaj Tripathi','Radhika Madan'
]) WITH ORDINALITY AS t(name, n)
CROSS JOIN LATERAL (SELECT '9' || lpad(((n * 48271) % 1000000000)::text, 9, '0') AS d) ph
CROSS JOIN LATERAL (SELECT (ARRAY['Mumbai','New Delhi','Bengaluru','Hyderabad','Chennai','Kolkata'])[1 + n % 6] AS c) ct;

-- App logins (timestamps with time zone)
CREATE TABLE logins (
    login_id         SERIAL PRIMARY KEY,
    contact_id       INT NOT NULL REFERENCES raw_contacts(contact_id),
    login_at         TIMESTAMPTZ NOT NULL,
    device           TEXT NOT NULL,
    success          BOOLEAN NOT NULL,
    session_seconds  INT
);
INSERT INTO logins (contact_id, login_at, device, success, session_seconds)
SELECT 1 + ((g * 7919) % 107) % 40,
       TIMESTAMPTZ '2025-01-01 00:00:00+05:30' + ((g * 7919) % (180 * 24 * 60)) * INTERVAL '1 minute',
       (ARRAY['android','ios','web','web','android'])[1 + g % 5],
       g % 9 <> 0,
       CASE WHEN g % 9 <> 0 THEN 30 + (g * 97) % 5400 END
FROM generate_series(1, 200) g;

-- Subscriptions (date ranges)
CREATE TABLE subscriptions (
    subscription_id  SERIAL PRIMARY KEY,
    contact_id       INT NOT NULL REFERENCES raw_contacts(contact_id),
    plan             TEXT NOT NULL,
    started_on       DATE NOT NULL,
    ended_on         DATE,              -- NULL = still active
    monthly_fee      NUMERIC(8,2) NOT NULL
);
INSERT INTO subscriptions (contact_id, plan, started_on, ended_on, monthly_fee)
SELECT n,
       (ARRAY['basic','standard','premium'])[1 + n % 3],
       DATE '2023-06-01' + (n * 23) % 600,
       CASE WHEN n % 3 = 0 THEN NULL ELSE DATE '2023-06-01' + (n * 23) % 600 + 30 + (n * 41) % 400 END,
       (ARRAY[199, 499, 799])[1 + n % 3]
FROM generate_series(1, 40) n;
