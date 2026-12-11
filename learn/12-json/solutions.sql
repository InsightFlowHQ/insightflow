-- Solutions: 12 JSON  (database: sql_json)
\c sql_json

-- 1
SELECT user_id, profile->>'name' AS name, profile->>'email' AS email FROM user_profiles;
-- 2
SELECT user_id, profile #>> '{address,city}' AS city FROM user_profiles;
-- 3
SELECT user_id, profile->>'name' FROM user_profiles WHERE NOT profile ? 'address';
-- 4
SELECT profile->>'name' FROM user_profiles WHERE (profile->'preferences'->>'veg')::boolean;
-- 5
SELECT profile->>'name' FROM user_profiles WHERE profile->'preferences'->'cuisines' ? 'chinese';
-- 6
SELECT profile->>'name' AS name, (profile->'loyalty'->>'points')::int AS points
FROM user_profiles WHERE profile->'loyalty'->>'tier' = 'gold' ORDER BY points DESC;
-- 7
SELECT COALESCE(profile->'loyalty'->>'tier', 'none') AS tier, COUNT(*) FROM user_profiles GROUP BY 1;
-- 8
SELECT profile->>'name' FROM user_profiles
WHERE profile @> '{"address":{"city":"Mumbai"}, "preferences":{"spice_level":"hot"}}';

-- 9
SELECT event_type, COUNT(*) FROM events GROUP BY event_type;
-- 10
SELECT (payload->>'order_id')::int AS order_id, payload->>'restaurant' AS restaurant,
       payload->'payment'->>'method' AS method, (payload->>'delivery_minutes')::int AS minutes
FROM events WHERE event_type = 'order_placed';
-- 11 (->> returns SQL NULL both for a JSON null and for a missing key)
SELECT payload->>'order_id', payload->'payment'->>'coupon' AS coupon
FROM events
WHERE event_type = 'order_placed' AND payload->'payment'->>'coupon' IS NOT NULL;
-- 12
SELECT e.payload->>'order_id' AS order_id, item->>'name' AS item,
       (item->>'qty')::int AS qty, (item->>'price')::numeric AS price
FROM events e, jsonb_array_elements(e.payload->'items') AS item
WHERE e.event_type = 'order_placed';
-- 13
SELECT e.payload->>'order_id' AS order_id,
       SUM((item->>'qty')::int * (item->>'price')::numeric) AS total
FROM events e, jsonb_array_elements(e.payload->'items') item
WHERE e.event_type = 'order_placed'
GROUP BY 1 ORDER BY total DESC;
-- 14
WITH o AS (
    SELECT e.payload->>'restaurant' AS restaurant, (e.payload->>'delivery_minutes')::int AS minutes,
           (SELECT SUM((i->>'qty')::int * (i->>'price')::numeric) FROM jsonb_array_elements(e.payload->'items') i) AS total
    FROM events e WHERE e.event_type = 'order_placed'
)
SELECT restaurant, SUM(total) AS revenue, ROUND(AVG(minutes), 1) AS avg_delivery_min
FROM o GROUP BY restaurant ORDER BY revenue DESC;
-- 15
SELECT payload->>'query' AS query, COUNT(*), ROUND(AVG((payload->>'results')::int), 1) AS avg_results
FROM events WHERE event_type = 'search' GROUP BY 1 ORDER BY 2 DESC;
-- 16
SELECT o.payload->>'restaurant' AS restaurant, ROUND(AVG((r.payload->>'stars')::int), 2) AS avg_stars, COUNT(*)
FROM events r
JOIN events o ON o.event_type = 'order_placed' AND o.payload->'order_id' = r.payload->'order_id'
WHERE r.event_type = 'review'
GROUP BY 1;
-- 17
SELECT DISTINCT jsonb_object_keys(payload) AS key FROM events ORDER BY key;

-- 18
SELECT jsonb_build_object('user', u.profile->>'name',
                          'orders', COUNT(e.event_id) FILTER (WHERE e.event_type = 'order_placed'),
                          'last_event', MAX(e.occurred_at))
FROM user_profiles u LEFT JOIN events e USING (user_id)
GROUP BY u.user_id, u.profile;
-- 19
SELECT jsonb_agg(jsonb_build_object('restaurant', restaurant, 'orders', n) ORDER BY n DESC)
FROM (SELECT payload->>'restaurant' AS restaurant, COUNT(*) AS n
      FROM events WHERE event_type = 'order_placed' GROUP BY 1) t;
-- 20
UPDATE user_profiles
SET profile = jsonb_set(profile, '{loyalty,points}', to_jsonb((profile->'loyalty'->>'points')::int + 100))
WHERE profile->'loyalty'->>'tier' = 'silver';
-- 21
UPDATE user_profiles SET profile = profile || '{"phone_verified": false}';
UPDATE user_profiles SET profile = profile - 'phone_verified';
-- 22 (parentheses needed around profile->'preferences': "-" binds tighter than "->")
UPDATE user_profiles
SET profile = jsonb_set(profile, '{preferences}',
        ((profile->'preferences') - 'spice_level') || jsonb_build_object('spice', profile->'preferences'->'spice_level'))
WHERE profile->'preferences' ? 'spice_level';

-- 23
SELECT event_id, jsonb_path_query(payload, '$.items[*] ? (@.price > 250)') AS pricey_item
FROM events WHERE event_type = 'order_placed';
-- 24
CREATE INDEX events_payload_gin ON events USING GIN (payload);
SET enable_seqscan = off;
EXPLAIN SELECT * FROM events WHERE payload @> '{"restaurant":"Pizza Planet"}';
RESET enable_seqscan;
-- 25
CREATE TABLE orders AS
SELECT (e.payload->>'order_id')::int AS order_id, e.user_id,
       e.payload->>'restaurant' AS restaurant,
       e.payload->'payment'->>'method' AS method,
       (SELECT SUM((i->>'qty')::int * (i->>'price')::numeric) FROM jsonb_array_elements(e.payload->'items') i) AS total
FROM events e WHERE e.event_type = 'order_placed';
ALTER TABLE orders ADD PRIMARY KEY (order_id);
SELECT * FROM orders LIMIT 5;
