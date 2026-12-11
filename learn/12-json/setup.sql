-- Module 12: JSON in PostgreSQL (jsonb operators, jsonb functions, arrays, GIN indexes)
-- Database: sql_json  (event tracking for a food-delivery app)
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP DATABASE IF EXISTS sql_json WITH (FORCE);
CREATE DATABASE sql_json;
\c sql_json
SET client_min_messages = warning;

CREATE TABLE user_profiles (
    user_id   INT PRIMARY KEY,
    profile   JSONB NOT NULL
);
INSERT INTO user_profiles
SELECT n, jsonb_build_object(
    'name', name,
    'email', lower(replace(name, ' ', '.')) || '@foodie.app',
    'address', jsonb_build_object(
        'city', (ARRAY['Mumbai','Delhi','Bengaluru','Hyderabad','Pune'])[1 + n % 5],
        'pincode', (400001 + n * 37)::text),
    'preferences', jsonb_build_object(
        'veg', n % 3 = 0,
        'cuisines', (ARRAY['["north indian","chinese"]','["south indian"]','["italian","mexican","thai"]',
                           '["biryani"]','["chinese","biryani","desserts"]'])[1 + n % 5]::jsonb,
        'spice_level', (ARRAY['mild','medium','hot'])[1 + n % 3]),
    'loyalty', CASE WHEN n % 4 = 0 THEN jsonb_build_object('tier', 'gold', 'points', n * 120)
                    WHEN n % 4 = 1 THEN jsonb_build_object('tier', 'silver', 'points', n * 40)
                    ELSE NULL END
) - CASE WHEN n % 7 = 0 THEN 'address' ELSE '' END    -- a few users have no address
FROM unnest(ARRAY[
 'Asha Bhosle','Bappi Lahiri','Chitra Iyer','Daler Mehndi','Ella Arun','Falu Shah','Gurdas Maan','Hariharan Iyer',
 'Ila Rao','Jagjit Singh','Kailash Kher','Lata Mangeshkar','Mohit Chauhan','Neha Kakkar','Osman Mir','Pankaj Udhas',
 'Rahat Fateh','Shreya Ghoshal','Talat Aziz','Udit Narayan','Vishal Dadlani','Wadali Brothers','Yo Yo Honey','Zubeen Garg',
 'Arijit Singh','Benny Dayal','Celina Jaitly','Darshan Raval','Euphoria Band','Farhan Saeed'
]) WITH ORDINALITY AS t(name, n);

CREATE TABLE events (
    event_id    SERIAL PRIMARY KEY,
    user_id     INT NOT NULL REFERENCES user_profiles(user_id),
    event_type  TEXT NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL,
    payload     JSONB NOT NULL
);
INSERT INTO events (user_id, event_type, occurred_at, payload)
SELECT 1 + (g * 7) % 30, et,
       TIMESTAMPTZ '2025-09-01 12:00+05:30' + g * INTERVAL '173 minutes',
       CASE et
         WHEN 'order_placed' THEN jsonb_build_object(
              'order_id', 5000 + g,
              'restaurant', (ARRAY['Biryani House','Dosa Corner','Pizza Planet','Wok Express','Sweet Tooth'])[1 + g % 5],
              'items', jsonb_build_array(
                  jsonb_build_object('name', 'Item ' || (g % 9 + 1), 'qty', 1 + g % 3, 'price', 120 + (g * 13) % 300),
                  jsonb_build_object('name', 'Item ' || (g % 4 + 10), 'qty', 1, 'price', 60 + (g * 7) % 150)),
              'payment', jsonb_build_object('method', (ARRAY['upi','card','cash','wallet'])[1 + g % 4],
                                            'coupon', CASE WHEN g % 5 = 0 THEN 'FEAST50' END),
              'delivery_minutes', 20 + (g * 11) % 40)
         WHEN 'search' THEN jsonb_build_object(
              'query', (ARRAY['biryani','paneer','pizza','momos','ice cream','dosa'])[1 + g % 6],
              'filters', jsonb_build_object('veg_only', g % 2 = 0, 'max_price', 200 + (g % 4) * 100),
              'results', (g * 17) % 40)
         ELSE jsonb_build_object(
              'order_id', 5000 + g - 1,
              'stars', 1 + (g * 3) % 5,
              'comment', (ARRAY['Loved it!','Too spicy','Late delivery','Cold food','Great value',NULL])[1 + g % 6])
       END
FROM generate_series(1, 90) g
CROSS JOIN LATERAL (SELECT (ARRAY['order_placed','search','order_placed','review'])[1 + g % 4] AS et) e;
