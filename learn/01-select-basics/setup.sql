-- Module 01: SELECT basics (filtering, sorting, NULLs, DISTINCT, LIMIT)
-- Database: sql_basics
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP DATABASE IF EXISTS sql_basics WITH (FORCE);
CREATE DATABASE sql_basics;
\c sql_basics
SET client_min_messages = warning;

CREATE TABLE employees (
    employee_id  INT PRIMARY KEY,
    first_name   TEXT NOT NULL,
    last_name    TEXT NOT NULL,
    email        TEXT,
    department   TEXT NOT NULL,
    job_title    TEXT NOT NULL,
    salary       NUMERIC(10,2) NOT NULL,
    hire_date    DATE NOT NULL,
    city         TEXT NOT NULL,
    manager_id   INT REFERENCES employees(employee_id),
    bonus_pct    INT
);

INSERT INTO employees VALUES
(1,'Aarav','Sharma','aarav.sharma@acme.com','Management','CEO',250000,'2015-01-12','Mumbai',NULL,20),
(2,'Priya','Patel','priya.patel@acme.com','Engineering','CTO',210000,'2015-03-01','Bengaluru',1,15),
(3,'Rohan','Mehta','rohan.mehta@acme.com','Sales','Sales Director',160000,'2016-06-15','Mumbai',1,12),
(4,'Sneha','Iyer','sneha.iyer@acme.com','Finance','CFO',200000,'2015-07-20','Mumbai',1,15),
(5,'Vikram','Singh','vikram.singh@acme.com','HR','HR Manager',120000,'2017-02-11','Delhi',1,8),
(6,'Ananya','Gupta','ananya.gupta@acme.com','Engineering','Senior Engineer',140000,'2017-09-05','Bengaluru',2,10),
(7,'Karan','Malhotra','karan.malhotra@acme.com','Engineering','Software Engineer',95000,'2019-04-22','Bengaluru',6,5),
(8,'Isha','Reddy','isha.reddy@acme.com','Engineering','Software Engineer',98000,'2020-01-13','Hyderabad',6,5),
(9,'Arjun','Nair',NULL,'Engineering','Junior Engineer',65000,'2022-07-01','Pune',6,NULL),
(10,'Meera','Joshi','meera.joshi@acme.com','Engineering','QA Engineer',78000,'2021-03-15','Pune',2,NULL),
(11,'Rahul','Verma','rahul.verma@acme.com','Sales','Account Executive',85000,'2018-05-30','Mumbai',3,10),
(12,'Pooja','Desai','pooja.desai@acme.com','Sales','Account Executive',82000,'2019-08-19','Delhi',3,10),
(13,'Aditya','Kumar','aditya.kumar@acme.com','Sales','Sales Associate',55000,'2022-11-07','Delhi',11,NULL),
(14,'Neha','Kapoor','neha.kapoor@acme.com','Marketing','Marketing Manager',115000,'2018-02-26','Mumbai',1,8),
(15,'Siddharth','Rao',NULL,'Marketing','Content Writer',60000,'2021-06-14','Remote',14,NULL),
(16,'Kavya','Pillai','kavya.pillai@acme.com','Marketing','SEO Specialist',68000,'2020-10-05','Chennai',14,NULL),
(17,'Manish','Agarwal','manish.agarwal@acme.com','Finance','Accountant',72000,'2019-12-02','Mumbai',4,5),
(18,'Divya','Menon','divya.menon@acme.com','Finance','Financial Analyst',88000,'2020-04-27','Bengaluru',4,6),
(19,'Nikhil','Bansal','nikhil.bansal@acme.com','HR','Recruiter',58000,'2021-09-20','Delhi',5,NULL),
(20,'Riya','Chatterjee','riya.chatterjee@acme.com','HR','HR Associate',52000,'2023-01-09','Kolkata',5,NULL),
(21,'Sanjay','Yadav','sanjay.yadav@acme.com','Engineering','DevOps Engineer',115000,'2018-10-15','Hyderabad',2,8),
(22,'Tanvi','Kulkarni','tanvi.kulkarni@acme.com','Engineering','Data Engineer',120000,'2019-02-18','Pune',2,8),
(23,'Harsh','Vardhan','harsh.vardhan@acme.com','Engineering','Software Engineer',92000,'2021-05-10','Bengaluru',6,5),
(24,'Aisha','Khan','aisha.khan@acme.com','Support','Support Lead',75000,'2018-08-08','Hyderabad',1,5),
(25,'Farhan','Sheikh',NULL,'Support','Support Agent',42000,'2022-03-21','Hyderabad',24,NULL),
(26,'Gauri','Bhat','gauri.bhat@acme.com','Support','Support Agent',44000,'2021-11-29','Remote',24,NULL),
(27,'Yash','Thakur','yash.thakur@acme.com','Sales','Sales Associate',57000,'2023-04-03','Mumbai',11,NULL),
(28,'Zoya','Mirza','zoya.mirza@acme.com','Marketing','Graphic Designer',64000,'2020-07-13','Delhi',14,NULL),
(29,'Kabir','Saxena','kabir.saxena@acme.com','Engineering','Intern',30000,'2024-06-01','Bengaluru',7,NULL),
(30,'Lakshmi','Narayan','lakshmi.narayan@acme.com','Finance','Intern',28000,'2024-06-15','Chennai',17,NULL),
(31,'Omkar','Patil','omkar.patil@acme.com','Engineering','Senior Engineer',145000,'2016-12-12','Pune',2,10),
(32,'Shreya','Ghosh','shreya.ghosh@acme.com','Engineering','Software Engineer',99000,'2020-09-01','Kolkata',31,5),
(33,'Varun','Chopra','varun.chopra@acme.com','Sales','Account Executive',87000,'2019-01-21','Bengaluru',3,10),
(34,'Nandini','Das',NULL,'Support','Support Agent',43000,'2023-08-14','Kolkata',24,NULL),
(35,'Abhishek','Jain','abhishek.jain@acme.com','Finance','Financial Analyst',90000,'2021-02-08','Delhi',4,6),
(36,'Simran','Kaur','simran.kaur@acme.com','Marketing','Social Media Manager',70000,'2022-05-16','Remote',14,NULL),
(37,'Deepak','Mishra','deepak.mishra@acme.com','Engineering','Data Scientist',130000,'2019-07-29','Bengaluru',2,8),
(38,'Bhavna','Arora','bhavna.arora@acme.com','HR','Recruiter',60000,'2020-12-07','Mumbai',5,NULL),
(39,'Kunal','Shah','kunal.shah@acme.com','Sales','Sales Associate',54000,'2024-01-15','Pune',11,NULL),
(40,'Ira','Sen','ira.sen@acme.com','Engineering','Junior Engineer',67000,'2023-10-02','Kolkata',31,NULL);

CREATE TABLE products (
    product_id       INT PRIMARY KEY,
    name             TEXT NOT NULL,
    category         TEXT NOT NULL,
    brand            TEXT NOT NULL,
    price            NUMERIC(10,2) NOT NULL,
    stock_qty        INT NOT NULL,
    rating           NUMERIC(2,1),
    launched_on      DATE NOT NULL,
    is_discontinued  BOOLEAN NOT NULL DEFAULT false
);

INSERT INTO products VALUES
(1,'Wireless Mouse','Electronics','Logi',899,120,4.3,'2021-03-10',false),
(2,'Mechanical Keyboard','Electronics','Keyzone',3499,45,4.6,'2022-01-15',false),
(3,'USB-C Hub','Electronics','Anker',1999,80,4.4,'2021-08-01',false),
(4,'27in Monitor','Electronics','ViewMax',15999,20,4.5,'2022-06-20',false),
(5,'Laptop Stand','Accessories','Deskly',1299,150,4.1,'2020-11-05',false),
(6,'Noise Cancelling Headphones','Electronics','Sonix',12999,30,4.7,'2023-02-14',false),
(7,'Webcam HD','Electronics','Logi',2499,0,3.9,'2020-05-18',true),
(8,'Desk Lamp','Home','Brightly',999,75,4.0,'2021-10-10',false),
(9,'Office Chair','Furniture','ErgoFit',8999,12,4.2,'2022-09-01',false),
(10,'Standing Desk','Furniture','ErgoFit',24999,5,4.6,'2023-05-25',false),
(11,'Notebook A5','Stationery','PaperCo',149,500,4.4,'2019-01-01',false),
(12,'Gel Pen Pack','Stationery','InkJoy',199,800,4.5,'2019-01-01',false),
(13,'Water Bottle','Home','HydroPeak',599,200,4.3,'2021-04-12',false),
(14,'Coffee Mug','Home','Brewly',349,0,4.1,'2020-02-02',true),
(15,'Phone Charger 20W','Electronics','Anker',1199,300,4.5,'2022-03-30',false),
(16,'Power Bank 10000mAh','Electronics','Anker',1799,140,4.4,'2021-12-12',false),
(17,'Bluetooth Speaker','Electronics','Sonix',3999,60,4.2,'2022-07-07',false),
(18,'Smart Watch','Electronics','Fitbyte',9999,25,4.0,'2023-08-18',false),
(19,'Yoga Mat','Sports','FlexFit',899,90,4.3,'2021-01-20',false),
(20,'Dumbbell Set','Sports','IronCore',2999,18,4.6,'2022-02-28',false),
(21,'Running Shoes','Sports','Stride',4599,40,4.4,'2023-03-03',false),
(22,'Backpack','Accessories','Trekker',1899,70,4.5,'2021-06-06',false),
(23,'Sunglasses','Accessories','Shade',1499,0,3.8,'2020-04-04',true),
(24,'Wall Clock','Home','Tempo',799,35,4.0,'2021-09-09',false),
(25,'Bookshelf','Furniture','WoodWorks',6999,8,4.3,'2022-10-10',false),
(26,'Sticky Notes','Stationery','PaperCo',99,1000,4.2,'2019-01-01',false),
(27,'Tablet 10in','Electronics','Pixelon',18999,15,4.3,'2023-11-11',false),
(28,'Cycling Helmet','Sports','Stride',2199,22,NULL,'2024-05-01',false),
(29,'Air Purifier','Home','PureAir',11999,10,NULL,'2024-07-15',false),
(30,'Gaming Mouse Pad','Accessories','Keyzone',499,0,4.1,'2020-08-08',true);
