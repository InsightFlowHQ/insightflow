# 12 · JSON / JSONB

**Database:** `sql_json` (food-delivery app)  
**Tables:** `user_profiles` (30, a `profile` JSONB column), `events` (90, a `payload` JSONB column with three different shapes: `order_placed`, `search`, `review`)  
**Topics:** `->` vs `->>`, `#>` / `#>>` paths, casting JSON values, `?` / `@>` operators, `jsonb_array_elements`, `jsonb_each`, `jsonb_build_object`, `jsonb_agg`, `jsonb_set`, `||` and `-` for editing, `jsonb_path_query` (SQL/JSON path), GIN indexes

Look at the data first: `SELECT jsonb_pretty(profile) FROM user_profiles LIMIT 2;`

## Reading JSON
1. Each user's name and email (`profile->>'name'`).
2. Each user's city (nested: `profile->'address'->>'city'`, or `profile #>> '{address,city}'`).
3. Users with **no** address key (`NOT profile ? 'address'`).
4. Vegetarian users (`(profile->'preferences'->>'veg')::boolean`).
5. Users who like **chinese** food (`profile->'preferences'->'cuisines' ? 'chinese'`).
6. Gold-tier users and their points, sorted by points (cast to int!).
7. Users per loyalty tier, including users with no tier.
8. Use `@>` to find users in Mumbai who like it hot: `profile @> '{"address":{"city":"Mumbai"}, "preferences":{"spice_level":"hot"}}'`.

## Events
9. Count events per `event_type`.
10. For `order_placed` events: order_id, restaurant, payment method, delivery minutes (as int).
11. Orders that used a coupon.
12. Unnest the `items` array: one row per item with name, qty, price (`jsonb_array_elements`).
13. Total value of each order (`SUM(qty * price)` over its items).
14. Revenue per restaurant, and average delivery time.
15. Most popular search query and the average number of results.
16. Average review stars per restaurant (join the review's `order_id` back to the `order_placed` event).
17. List all distinct top-level keys used across all payloads (`jsonb_object_keys`).

## Building & changing JSON
18. Build one JSON object per user: `{"user": name, "orders": n, "last_event": ...}` (`jsonb_build_object`).
19. One JSON array of all restaurants with their order counts (`jsonb_agg`).
20. Give every silver user 100 bonus points (`jsonb_set` + cast arithmetic).
21. Add a `"phone_verified": false` key to every profile (`||`). Then remove it again (`-`).
22. Rename the key `spice_level` → `spice` inside preferences for every user.

## Path queries & indexing
23. Using `jsonb_path_query`, get every item price over 250 across all orders: `'$.items[*] ? (@.price > 250)'`.
24. Create a GIN index on `events(payload)` and check with `EXPLAIN` that `payload @> '{"restaurant":"Pizza Planet"}'` can use it (on tiny tables the planner may still prefer a Seq Scan — try `SET enable_seqscan = off;` to see the index plan).
25. Turn the JSON orders into a proper relational table `orders(order_id, user_id, restaurant, method, total)` with `CREATE TABLE … AS SELECT`.

Answers: [`solutions.sql`](solutions.sql)
