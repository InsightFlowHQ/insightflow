-- Module 02: Aggregation (COUNT/SUM/AVG/MIN/MAX, GROUP BY, HAVING, FILTER, ROLLUP)
-- Database: sql_aggregation
-- Run this SQL while connected to sql_aggregation.
SET client_min_messages = warning;

DROP VIEW IF EXISTS sales_with_revenue;
DROP TABLE IF EXISTS sales;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS sales_reps;

CREATE TABLE sales_reps (
    rep_id        SERIAL PRIMARY KEY,
    rep_name      TEXT NOT NULL,
    region        TEXT NOT NULL,
    hire_date     DATE NOT NULL,
    annual_quota  NUMERIC(12,2) NOT NULL
);

INSERT INTO sales_reps (rep_name, region, hire_date, annual_quota)
SELECT name,
       (ARRAY['North','South','East','West'])[1 + n % 4],
       DATE '2018-01-01' + (n * 53)::int,
       500000 + (n % 5) * 100000
FROM unnest(ARRAY[
 'Amit Rana','Bhavya Shetty','Chirag Doshi','Diya Bose','Eshan Kohli','Fatima Ali',
 'Gaurav Sethi','Hema Rawat','Imran Qureshi','Jaya Pandey','Kiran Dutta','Lavanya Rao',
 'Mohit Garg','Nisha Tiwari','Ojas Bhalla','Pallavi Kaul','Qadir Hussain','Ritika Sood',
 'Sahil Arora','Tara Venkat','Uday Chauhan','Vani Krishnan','Wasim Akhtar','Yamini Goel',
 'Zubin Irani','Aditi Rane','Bharat Lal','Chetna Modi','Dev Anand','Ekta Bhatia'
]) WITH ORDINALITY AS t(name, n);

CREATE TABLE products (
    product_id  SERIAL PRIMARY KEY,
    name        TEXT NOT NULL,
    category    TEXT NOT NULL,
    unit_price  NUMERIC(10,2) NOT NULL,
    unit_cost   NUMERIC(10,2) NOT NULL
);

INSERT INTO products (name, category, unit_price, unit_cost) VALUES
('Laptop Pro 14','Computers',95000,72000),('Laptop Air 13','Computers',68000,52000),
('Desktop Tower','Computers',55000,41000),('Mini PC','Computers',32000,24000),
('Gaming Laptop','Computers',120000,94000),('Smartphone X','Phones',45000,33000),
('Smartphone Lite','Phones',18000,12500),('Feature Phone','Phones',2500,1600),
('Foldable Phone','Phones',135000,101000),('Phone Case','Accessories',799,250),
('Screen Guard','Accessories',499,120),('Wireless Earbuds','Audio',5999,3200),
('Over-ear Headphones','Audio',8999,5200),('Soundbar','Audio',14999,9800),
('Smart Speaker','Audio',4999,2900),('Tablet 11','Tablets',38000,28000),
('Tablet Mini','Tablets',24000,17500),('E-Reader','Tablets',12000,8200),
('Stylus Pen','Accessories',3999,1500),('Laptop Bag','Accessories',2499,900),
('Monitor 24','Displays',13000,9300),('Monitor 32 4K','Displays',34000,25500),
('Projector','Displays',42000,31000),('Webcam 4K','Accessories',6999,3900),
('Router AX','Networking',7999,5100),('Mesh WiFi Kit','Networking',18999,12900),
('Network Switch','Networking',3499,2100),('Smartwatch','Wearables',21000,14500),
('Fitness Band','Wearables',3499,1900),('VR Headset','Wearables',49000,37000);

CREATE TABLE sales (
    sale_id       SERIAL PRIMARY KEY,
    sale_date     DATE NOT NULL,
    rep_id        INT NOT NULL REFERENCES sales_reps(rep_id),
    product_id    INT NOT NULL REFERENCES products(product_id),
    channel       TEXT NOT NULL,
    customer_type TEXT NOT NULL,
    quantity      INT NOT NULL,
    unit_price    NUMERIC(10,2) NOT NULL,
    discount_pct  INT NOT NULL DEFAULT 0
);

-- 400 deterministic (repeatable) sales rows across 2024-2025
INSERT INTO sales (sale_date, rep_id, product_id, channel, customer_type, quantity, unit_price, discount_pct)
SELECT DATE '2024-01-01' + ((g * 7919) % 731),
       1 + ((g * 7919) % 101) % 30,
       p.product_id,
       (ARRAY['Online','Retail','Partner','Online'])[1 + (g * 11) % 4],
       (ARRAY['Consumer','Business','Consumer','Education','Government'])[1 + (g * 3) % 5],
       1 + (g * 7) % 9,
       p.unit_price,
       (ARRAY[0,0,0,5,10,15,20])[1 + g % 7]
FROM generate_series(1, 400) AS g
JOIN products p ON p.product_id = 1 + ((g * 104729) % 103) % 30;

-- handy derived column for practice
CREATE VIEW sales_with_revenue AS
SELECT s.*,
       ROUND(s.quantity * s.unit_price * (100 - s.discount_pct) / 100.0, 2) AS revenue
FROM sales s;
