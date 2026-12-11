-- Module 04: Subqueries & CTEs (scalar/correlated subqueries, EXISTS, WITH, recursive CTEs)
-- Database: sql_subqueries_ctes  (an online shop + its staff org chart)
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP DATABASE IF EXISTS sql_subqueries_ctes WITH (FORCE);
CREATE DATABASE sql_subqueries_ctes;
\c sql_subqueries_ctes
SET client_min_messages = warning;

-- category tree (parent_id = NULL means top level) -> recursive CTE practice
CREATE TABLE categories (
    category_id  INT PRIMARY KEY,
    name         TEXT NOT NULL,
    parent_id    INT REFERENCES categories(category_id)
);
INSERT INTO categories VALUES
(1,'All Products',NULL),
(2,'Electronics',1),(3,'Home & Kitchen',1),(4,'Fashion',1),
(5,'Computers',2),(6,'Mobiles',2),(7,'Audio',2),
(8,'Laptops',5),(9,'Accessories',5),
(10,'Cookware',3),(11,'Furniture',3),
(12,'Men',4),(13,'Women',4),(14,'Footwear',4),(15,'Sports Shoes',14);

CREATE TABLE customers (
    customer_id  SERIAL PRIMARY KEY,
    name         TEXT NOT NULL,
    city         TEXT NOT NULL,
    signup_date  DATE NOT NULL,
    is_premium   BOOLEAN NOT NULL
);
INSERT INTO customers (name, city, signup_date, is_premium)
SELECT name,
       (ARRAY['Mumbai','Delhi','Bengaluru','Hyderabad','Chennai','Pune','Kolkata','Ahmedabad'])[1 + n % 8],
       DATE '2022-01-01' + (n * 29)::int,
       n % 4 = 0
FROM unnest(ARRAY[
 'Arjun Kapoor','Bela Sharma','Chandan Roy','Disha Patani','Eklavya Singh','Farah Khan','Girish Kumar','Hina Mir',
 'Indra Nooyi','Jatin Lalit','Kriti Sanon','Lalit Modi','Mira Rajput','Naveen Jindal','Ojasvi Rao','Prakash Jha',
 'Qamar Ali','Radhika Apte','Sunil Grover','Tisca Chopra','Umesh Yadav','Vidya Balan','Waheeda Rehman','Xavier Dsouza',
 'Yogesh Raj','Zakir Hussain','Alia Bhatt','Bobby Deol','Chitra Singh','Dilip Joshi','Esha Gupta','Faisal Khan',
 'Gul Panag','Harbhajan Singh','Ileana Cruz','Javed Akhtar','Kajol Devgan','Lucky Ali','Manoj Bajpai','Nargis Fakhri'
]) WITH ORDINALITY AS t(name, n);

CREATE TABLE products (
    product_id   SERIAL PRIMARY KEY,
    name         TEXT NOT NULL,
    category_id  INT NOT NULL REFERENCES categories(category_id),
    price        NUMERIC(10,2) NOT NULL
);
INSERT INTO products (name, category_id, price) VALUES
('UltraBook 14',8,82000),('GamerBook 16',8,135000),('StudentBook 13',8,42000),('Wireless Mouse',9,1200),
('Laptop Sleeve',9,1500),('USB-C Dock',9,6500),('Phone Alpha',6,62000),('Phone Beta',6,28000),
('Phone Gamma',6,14500),('Earbuds Pro',7,12000),('Studio Headphones',7,18500),('Party Speaker',7,22000),
('Non-stick Pan',10,1899),('Pressure Cooker',10,3200),('Chef Knife Set',10,4500),('Dining Table',11,38000),
('Office Chair',11,12500),('Bean Bag',11,3999),('Linen Shirt',12,2200),('Chinos',12,2600),
('Silk Saree',13,9800),('Kurti Set',13,2800),('Denim Jacket',13,4200),('Leather Loafers',14,5400),
('Sandals',14,1600),('Trail Runner',15,7800),('Court Sneaker',15,6200),('Marathon Pro',15,11500),
('Smart TV Remote',2,1300),('Gift Card',1,1000);

CREATE TABLE orders (
    order_id     SERIAL PRIMARY KEY,
    customer_id  INT NOT NULL REFERENCES customers(customer_id),
    order_date   DATE NOT NULL,
    status       TEXT NOT NULL
);
-- customers 37..40 never order
INSERT INTO orders (customer_id, order_date, status)
SELECT 1 + ((g * 7919) % 101) % 36,
       DATE '2024-01-01' + ((g * 37) % 700),
       (ARRAY['delivered','delivered','delivered','shipped','cancelled','returned','delivered'])[1 + g % 7]
FROM generate_series(1, 150) g;

CREATE TABLE order_items (
    order_id    INT NOT NULL REFERENCES orders(order_id),
    product_id  INT NOT NULL REFERENCES products(product_id),
    quantity    INT NOT NULL,
    unit_price  NUMERIC(10,2) NOT NULL,
    PRIMARY KEY (order_id, product_id)
);
INSERT INTO order_items (order_id, product_id, quantity, unit_price)
SELECT o.order_id, p.product_id, 1 + (o.order_id + k) % 3, p.price
FROM orders o
CROSS JOIN generate_series(1, 4) k
JOIN products p ON p.product_id = 1 + (o.order_id * 5 + k * 11) % 29
WHERE k <= 1 + o.order_id % 4;

-- company org chart -> recursive CTE practice
CREATE TABLE staff (
    staff_id    INT PRIMARY KEY,
    name        TEXT NOT NULL,
    title       TEXT NOT NULL,
    manager_id  INT REFERENCES staff(staff_id),
    salary      INT NOT NULL
);
INSERT INTO staff VALUES
(1,'Radha Krishnan','CEO',NULL,400000),
(2,'Mukesh Arora','VP Engineering',1,280000),(3,'Seema Pahwa','VP Operations',1,260000),(4,'Tariq Anwar','VP Sales',1,270000),
(5,'Leena Chandra','Engineering Manager',2,190000),(6,'Paresh Rawal','Engineering Manager',2,185000),
(7,'Kirti Kulhari','Warehouse Manager',3,120000),(8,'Naseer Shah','Logistics Manager',3,125000),
(9,'Bina Kak','Regional Sales Head',4,170000),(10,'Om Puri','Regional Sales Head',4,165000),
(11,'Anu Malik','Senior Developer',5,150000),(12,'Ravi Teja','Developer',5,110000),(13,'Sara Ali','Developer',5,105000),
(14,'Vijay Raaz','Senior Developer',6,148000),(15,'Konkona Sen','Developer',6,108000),(16,'Rajat Kapoor','QA Engineer',6,90000),
(17,'Gulshan Grover','Picker',7,32000),(18,'Lillete Dubey','Picker',7,31000),(19,'Satish Shah','Packer',7,30000),
(20,'Boman Irani','Driver',8,35000),(21,'Sharmila Tagore','Dispatcher',8,45000),
(22,'Amol Palekar','Sales Executive',9,70000),(23,'Deepti Naval','Sales Executive',9,72000),(24,'Farooq Sheikh','Sales Executive',9,68000),
(25,'Ratna Pathak','Sales Executive',10,71000),(26,'Kulbhushan Kharbanda','Sales Executive',10,69000),
(27,'Ila Arun','Junior Developer',11,70000),(28,'Pankaj Kapur','Junior Developer',14,72000),
(29,'Shabana Azmi','Intern',27,25000),(30,'Smita Patil','Intern',28,25000);
