-- Module 07: Designing tables (CREATE/ALTER/DROP, data types, keys, constraints, cleaning bad data)
-- Database: sql_ddl  (a library whose tables were created WITHOUT any constraints - and it shows)
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP DATABASE IF EXISTS sql_ddl WITH (FORCE);
CREATE DATABASE sql_ddl;
\c sql_ddl
SET client_min_messages = warning;

-- No primary keys, no foreign keys, no checks. Your job is to fix that.
CREATE TABLE members (
    member_id   INT,
    full_name   TEXT,
    email       TEXT,
    phone       TEXT,
    joined_on   TEXT,      -- stored as text on purpose (bad!)
    age         INT
);
INSERT INTO members
SELECT n, name,
       lower(replace(name, ' ', '.')) || '@mail.com',
       '9' || lpad(((n * 98765) % 1000000000)::text, 9, '0'),
       to_char(DATE '2023-01-01' + (n * 11)::int, 'YYYY-MM-DD'),
       18 + (n * 7) % 50
FROM unnest(ARRAY[
 'Anil Mehta','Bina Roy','Chetan Bhagat','Deepa Sahi','Elango Kumar','Firoz Khan','Geeta Basra','Hari Om',
 'Indu Sharma','Jeet Ganguly','Kamala Das','Lal Bahadur','Mala Sinha','Nanda Kishore','Omana Kutty','Pritam Singh',
 'Rani Mukerji','Sachin Pilot','Tabu Hashmi','Uma Bharti','Vasant Rao','Waheeda Begum','Yamuna Devi','Zubeida Khan',
 'Arun Jaitley','Bimal Jalan','Charu Lata','Dinesh Karthik','Elina Samantray','Farida Jalal'
]) WITH ORDINALITY AS t(name, n);
-- the mess:
INSERT INTO members VALUES
 (31,'Bina Roy','bina.roy@mail.com','9000000031','2024-05-05',29),       -- duplicate email
 (32,'Ghost Member',NULL,NULL,'2024-06-01',40),                           -- missing email
 (33,'  kiran  bedi ','KIRAN.BEDI@MAIL.COM','90000-00033','2024-07-07',-4), -- bad age, messy text
 (10,'Jeet G. (dup id)','jeet.dup@mail.com','9000000034','2024-08-08',33),  -- duplicate member_id
 (35,'Old Timer','old.timer@mail.com','9000000035','2019-02-30',150);     -- impossible date & age

CREATE TABLE books (
    book_id     INT,
    isbn        TEXT,
    title       TEXT,
    author      TEXT,
    genre       TEXT,
    published   INT,
    copies      INT
);
INSERT INTO books
SELECT n, '978-81-' || lpad((n * 7331 % 100000)::text, 5, '0') || '-' || (n % 10),
       title, author,
       (ARRAY['Fiction','Non-fiction','Science','History','Poetry','Children'])[1 + n % 6],
       1950 + (n * 13) % 75, 1 + n % 5
FROM unnest(
 ARRAY['The Silent River','Monsoon Letters','City of Lamps','The Tea Garden','Numbers Everywhere','A Short History of Time Zones',
       'The Last Maharaja','Songs of the Desert','Clouds for Kids','The Code Breakers','Spice Routes','Midnight Train',
       'Physics for Poets','The Banyan Tree','Ocean of Stories','Mountains Calling','Starlight Tales','The Indus Mystery',
       'Learning to Fly','Paper Boats','The Quantum Garden','Empires of Sand','Little Elephant','The Green Valley',
       'Algorithms Unplugged','Echoes','The Brave Sparrow','Kingdom of Glass','River Poems','The Map Maker'],
 ARRAY['Meera Kapoor','Arun Nair','S. Iqbal','Latha Rao','K. Venkat','Priya Sethi','R. Singh','Farida Ali','Tina Joseph',
       'V. Raman','Neel Basu','Ruth Dsouza','A. Chatterjee','Om Prakash','Salma Rizvi','D. Thapa','Gita Menon','H. Patel',
       'Ira Bose','Manu Pillai','Zoya Hasan','B. Rathore','Rumi Das','Asha Kulkarni','P. Gopal','Nina Shah','Sunny Paul',
       'Kavita Jain','Lalit Arya','Joy Mathew']
) WITH ORDINALITY AS t(title, author, n);
INSERT INTO books VALUES
 (31,'978-81-07331-1','The Silent River (2nd ed.)','Meera Kapoor','Fiction',2020,2),  -- duplicate isbn of book 1
 (32,NULL,'Untitled Draft',NULL,'Fiction',2030,-1);                                   -- future year, negative copies

CREATE TABLE loans (
    loan_id      INT,
    book_id      INT,
    member_id    INT,
    loaned_on    DATE,
    returned_on  DATE
);
INSERT INTO loans
SELECT g, 1 + (g * 7) % 30, 1 + (g * 11) % 30,
       DATE '2025-01-01' + (g * 5) % 300,
       CASE WHEN g % 4 = 0 THEN NULL ELSE DATE '2025-01-01' + (g * 5) % 300 + 3 + g % 20 END
FROM generate_series(1, 55) g;
INSERT INTO loans VALUES
 (56, 5, 99, '2025-03-01', '2025-03-10'),    -- member 99 does not exist
 (57, 77, 3, '2025-04-01', NULL),            -- book 77 does not exist
 (58, 8, 4, '2025-05-10', '2025-05-01'),     -- returned before it was loaned
 (59, 9, 5, NULL, NULL),                     -- no loan date
 (60, 12, 6, '2025-06-01', '2025-06-15');
