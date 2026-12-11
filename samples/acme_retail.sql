-- Acme Retail: a sample dataset that ships with InsightFlow.
-- PostgreSQL dialect. Two years of orders for an online and in-store retailer.
SELECT setseed(0.42);

CREATE TABLE regions (
    region_id   SERIAL PRIMARY KEY,
    region_name TEXT NOT NULL,
    country     TEXT NOT NULL
);
INSERT INTO regions (region_name, country) VALUES
 ('North', 'India'), ('South', 'India'), ('East', 'India'), ('West', 'India'),
 ('Central', 'India'), ('Gulf', 'UAE'), ('Singapore', 'Singapore');

CREATE TABLE stores (
    store_id   SERIAL PRIMARY KEY,
    store_name TEXT NOT NULL,
    region_id  INT NOT NULL REFERENCES regions(region_id),
    opened_on  DATE NOT NULL,
    store_type TEXT NOT NULL
);
INSERT INTO stores (store_name, region_id, opened_on, store_type)
SELECT s.name, s.region, s.opened::date, s.kind
FROM (VALUES
 ('Delhi Connaught', 1, '2016-04-01', 'Flagship'), ('Chandigarh Sector 17', 1, '2019-08-15', 'Mall'),
 ('Bengaluru Indiranagar', 2, '2017-01-10', 'Flagship'), ('Chennai T Nagar', 2, '2018-06-20', 'High street'),
 ('Kolkata Park Street', 3, '2018-11-01', 'High street'), ('Mumbai Bandra', 4, '2015-09-09', 'Flagship'),
 ('Pune Koregaon', 4, '2020-02-14', 'Mall'), ('Ahmedabad SG Road', 4, '2021-07-01', 'Mall'),
 ('Nagpur Civil Lines', 5, '2022-03-03', 'Outlet'), ('Dubai Mall', 6, '2019-12-12', 'Mall'),
 ('Singapore Orchard', 7, '2021-10-10', 'Flagship'), ('Online Store', 5, '2015-01-01', 'Online')
) AS s(name, region, opened, kind);

CREATE TABLE categories (
    category_id   SERIAL PRIMARY KEY,
    category_name TEXT NOT NULL
);
INSERT INTO categories (category_name) VALUES
 ('Laptops'), ('Phones'), ('Audio'), ('Wearables'), ('Accessories'), ('Smart Home');

CREATE TABLE products (
    product_id   SERIAL PRIMARY KEY,
    product_name TEXT NOT NULL,
    category_id  INT NOT NULL REFERENCES categories(category_id),
    unit_price   NUMERIC(10,2) NOT NULL,
    unit_cost    NUMERIC(10,2) NOT NULL,
    launched_on  DATE NOT NULL
);
INSERT INTO products (product_name, category_id, unit_price, unit_cost, launched_on) VALUES
 ('Aero 14 Laptop', 1, 84999, 66000, '2023-03-01'), ('Aero 16 Pro Laptop', 1, 129999, 98000, '2023-09-01'),
 ('Swift 13 Ultrabook', 1, 69999, 54000, '2022-11-15'), ('Titan Gaming Laptop', 1, 149999, 118000, '2024-02-01'),
 ('Nova X Phone', 2, 54999, 41000, '2023-08-20'), ('Nova Lite Phone', 2, 19999, 14200, '2022-05-05'),
 ('Nova Fold', 2, 139999, 104000, '2024-07-10'), ('Pulse 5G Phone', 2, 29999, 21500, '2023-01-12'),
 ('Echo Buds', 3, 4999, 2300, '2022-09-09'), ('Echo Buds Pro', 3, 12999, 6900, '2023-10-01'),
 ('Studio Headphones', 3, 18999, 10400, '2022-04-18'), ('Boom Soundbar', 3, 24999, 15600, '2023-06-30'),
 ('Pocket Speaker', 3, 3499, 1600, '2021-12-01'), ('Orbit Watch', 4, 24999, 16200, '2023-09-15'),
 ('Orbit Watch Sport', 4, 14999, 9100, '2024-03-01'), ('Fit Band 3', 4, 3999, 1900, '2022-01-20'),
 ('Ring Tracker', 4, 21999, 13800, '2024-09-01'), ('USB-C Charger 65W', 5, 2499, 900, '2021-06-01'),
 ('Laptop Sleeve', 5, 1999, 600, '2021-06-01'), ('Wireless Mouse', 5, 1499, 520, '2021-03-01'),
 ('Mechanical Keyboard', 5, 6999, 3600, '2022-08-08'), ('Phone Case', 5, 999, 210, '2021-01-01'),
 ('Power Bank 20k', 5, 2999, 1400, '2022-10-10'), ('Smart Bulb', 6, 899, 380, '2022-02-02'),
 ('Smart Plug', 6, 1299, 540, '2022-02-02'), ('Video Doorbell', 6, 8999, 5200, '2023-04-04'),
 ('Home Hub Display', 6, 11999, 7300, '2023-11-11'), ('Security Camera', 6, 5999, 3300, '2023-05-05');

CREATE TABLE customers (
    customer_id SERIAL PRIMARY KEY,
    full_name   TEXT NOT NULL,
    email       TEXT NOT NULL UNIQUE,
    segment     TEXT NOT NULL,
    region_id   INT NOT NULL REFERENCES regions(region_id),
    signup_date DATE NOT NULL,
    is_member   BOOLEAN NOT NULL
);
INSERT INTO customers (full_name, email, segment, region_id, signup_date, is_member)
SELECT f.first || ' ' || l.last,
       lower(f.first || '.' || l.last || g) || '@example.com',
       (ARRAY['Consumer','Consumer','Consumer','Small Business','Corporate'])[1 + floor(random() * 5)::int],
       1 + floor(random() * 7)::int,
       DATE '2021-01-01' + floor(random() * 1460)::int,
       random() < 0.35
FROM generate_series(1, 600) AS g
CROSS JOIN LATERAL (SELECT (ARRAY['Aarav','Diya','Kabir','Meera','Rohan','Saanvi','Vihaan','Anaya','Arjun','Isha',
        'Reyansh','Kiara','Aditya','Myra','Dev','Tara','Neil','Zoya','Yash','Riya','Omar','Lina','Wei','Mei'])[1 + (g * 7) % 24] AS first) f
CROSS JOIN LATERAL (SELECT (ARRAY['Sharma','Iyer','Khan','Patel','Reddy','Das','Mehta','Nair','Gupta','Bose',
        'Singh','Kapoor','Rao','Joshi','Chopra','Tan','Lim','Haddad'])[1 + (g * 11) % 18] AS last) l;

CREATE TABLE orders (
    order_id     SERIAL PRIMARY KEY,
    customer_id  INT NOT NULL REFERENCES customers(customer_id),
    store_id     INT NOT NULL REFERENCES stores(store_id),
    order_date   DATE NOT NULL,
    channel      TEXT NOT NULL,
    status       TEXT NOT NULL,
    payment_type TEXT NOT NULL
);
INSERT INTO orders (customer_id, store_id, order_date, channel, status, payment_type)
SELECT 1 + floor(random() * 600)::int,
       st.store_id,
       d.day,
       CASE WHEN st.store_id = 12 THEN 'Online' ELSE 'In-store' END,
       (ARRAY['Delivered','Delivered','Delivered','Delivered','Delivered','Delivered','Shipped','Returned','Cancelled'])[1 + floor(random() * 9)::int],
       (ARRAY['Card','Card','UPI','UPI','UPI','Wallet','Cash','EMI'])[1 + floor(random() * 8)::int]
FROM generate_series(DATE '2024-01-01', DATE '2025-12-31', INTERVAL '1 day') AS d(day)
CROSS JOIN LATERAL generate_series(1, 3 + floor(random() * 4)::int
    + CASE WHEN extract(month FROM d.day) IN (10, 11, 12) THEN 3 ELSE 0 END
    + CASE WHEN extract(year FROM d.day) = 2025 THEN 1 ELSE 0 END) AS n
CROSS JOIN LATERAL (SELECT CASE WHEN random() + 0 * n < 0.38 THEN 12 ELSE 1 + floor(random() * 11 + 0 * n)::int END AS store_id) AS st;

CREATE TABLE order_items (
    order_item_id SERIAL PRIMARY KEY,
    order_id      INT NOT NULL REFERENCES orders(order_id),
    product_id    INT NOT NULL REFERENCES products(product_id),
    quantity      INT NOT NULL,
    unit_price    NUMERIC(10,2) NOT NULL,
    discount_pct  NUMERIC(4,1) NOT NULL DEFAULT 0
);
INSERT INTO order_items (order_id, product_id, quantity, unit_price, discount_pct)
SELECT o.order_id, p.product_id,
       CASE WHEN p.unit_price < 5000 THEN 1 + floor(random() * 3)::int ELSE 1 END,
       p.unit_price,
       (ARRAY[0,0,0,0,5,10,15,20])[1 + floor(random() * 8)::int]
FROM orders o
CROSS JOIN LATERAL generate_series(1, 1 + floor(random() * 3)::int) AS k
CROSS JOIN LATERAL (SELECT product_id, unit_price FROM products
                    WHERE launched_on <= o.order_date
                    ORDER BY random() + 0 * o.order_id + 0 * k LIMIT 1) AS p;

CREATE TABLE marketing_spend (
    month     DATE NOT NULL,
    channel   TEXT NOT NULL,
    spend     NUMERIC(12,2) NOT NULL,
    clicks    INT NOT NULL,
    PRIMARY KEY (month, channel)
);
INSERT INTO marketing_spend (month, channel, spend, clicks)
SELECT m::date, c.channel,
       round((c.base * (1 + 0.25 * sin(extract(month FROM m) / 2.0)) * (0.85 + random() * 0.3))::numeric, 2),
       floor(c.base / c.cpc * (0.8 + random() * 0.4))::int
FROM generate_series(DATE '2024-01-01', DATE '2025-12-01', INTERVAL '1 month') AS m
CROSS JOIN (VALUES ('Search', 420000, 18.0), ('Social', 310000, 9.5), ('Email', 60000, 2.2),
                   ('Affiliates', 150000, 12.0), ('TV', 900000, 160.0)) AS c(channel, base, cpc);

CREATE VIEW order_revenue AS
SELECT o.order_id, o.order_date, o.channel, o.status, o.store_id, o.customer_id,
       sum(i.quantity * i.unit_price * (1 - i.discount_pct / 100))::numeric(12,2) AS revenue,
       sum(i.quantity * (i.unit_price * (1 - i.discount_pct / 100) - p.unit_cost))::numeric(12,2) AS profit,
       sum(i.quantity) AS units
FROM orders o
JOIN order_items i ON i.order_id = o.order_id
JOIN products p ON p.product_id = i.product_id
GROUP BY o.order_id;
