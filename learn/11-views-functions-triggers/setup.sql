-- Module 11: Views, materialized views, functions, procedures & triggers
-- Database: sql_views_functions  (a hospital clinic)
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP DATABASE IF EXISTS sql_views_functions WITH (FORCE);
CREATE DATABASE sql_views_functions;
\c sql_views_functions
SET client_min_messages = warning;

CREATE TABLE doctors (
    doctor_id     SERIAL PRIMARY KEY,
    name          TEXT NOT NULL,
    specialty     TEXT NOT NULL,
    fee           NUMERIC(8,2) NOT NULL,
    joined_on     DATE NOT NULL
);
INSERT INTO doctors (name, specialty, fee, joined_on)
SELECT 'Dr. ' || name,
       (ARRAY['Cardiology','Dermatology','Orthopedics','Pediatrics','General Medicine','Neurology','ENT','Ophthalmology'])[1 + n % 8],
       500 + (n % 6) * 250,
       DATE '2010-01-01' + (n * 173)::int
FROM unnest(ARRAY[
 'Aruna Rao','Bharat Vyas','Charu Sethi','Devendra Jha','Esha Deol','Feroz Gandhi','Gopal Varma','Hemant Joshi',
 'Indira Rao','Jagdish Sinha','Kusum Lata','Lokesh Rahul','Madhuri Dixit','Narendra Pal','Oindrila Sen','Prem Chopra',
 'Rakhi Gulzar','Shyam Benegal','Tanuja Mukherjee','Uttam Kumar','Vimal Patel','Yasmin Shaikh','Zarina Wahab','Ashok Kumar',
 'Balraj Sahni','Chandni Sharma','Danny Denzongpa','Eena Meena','Farida Bano','Gulzar Ahmed'
]) WITH ORDINALITY AS t(name, n);

CREATE TABLE patients (
    patient_id    SERIAL PRIMARY KEY,
    name          TEXT NOT NULL,
    gender        CHAR(1) NOT NULL CHECK (gender IN ('M','F','O')),
    birth_date    DATE NOT NULL,
    city          TEXT NOT NULL,
    phone         TEXT NOT NULL,
    insurance     TEXT
);
INSERT INTO patients (name, gender, birth_date, city, phone, insurance)
SELECT name, g,
       DATE '1945-01-01' + (n * 811)::int,
       (ARRAY['Mumbai','Thane','Navi Mumbai','Pune'])[1 + n % 4],
       '98' || lpad(((n * 524287) % 100000000)::text, 8, '0'),
       (ARRAY['StarHealth','HDFC Ergo',NULL,'ICICI Lombard',NULL])[1 + n % 5]
FROM unnest(
 ARRAY['Raju Rastogi','Farhan Qureshi','Pia Sahastrabuddhe','Chatur Ramalingam','Virus Sahastrabuddhe','Joy Lobo','Millimeter Singh','Rancho Chanchad',
       'Geet Dhillon','Aditya Kashyap','Naina Talwar','Bunny Thapar','Aditi Mehra','Avi Kapoor','Kabir Thapar','Laila Mehta',
       'Simran Singh','Raj Malhotra','Anjali Sharma','Rahul Khanna','Tina Malhotra','Pooja Shergill','Rohit Mehra','Jaadu Alien',
       'Munna Bhai','Circuit Hussain','Chinkit Sood','Lucky Singh','Babu Rao','Shyam Thakur','Raju Bhai','Anuradha Roy',
       'Veeru Singh','Basanti Devi','Jai Dev','Radha Thakur','Gabbar Ji','Mausi Devi','Soorma Bhopali','Kalia Kumar'],
 ARRAY['M','M','F','M','M','M','M','M','F','M','F','M','F','M','M','F','F','M','F','M','F','F','M','O',
       'M','M','M','M','M','M','M','F','M','F','M','F','M','F','M','M']
) WITH ORDINALITY AS t(name, g, n);

CREATE TABLE appointments (
    appointment_id  SERIAL PRIMARY KEY,
    patient_id      INT NOT NULL REFERENCES patients(patient_id),
    doctor_id       INT NOT NULL REFERENCES doctors(doctor_id),
    scheduled_at    TIMESTAMP NOT NULL,
    status          TEXT NOT NULL CHECK (status IN ('scheduled','completed','cancelled','no_show')),
    diagnosis       TEXT,
    fee_charged     NUMERIC(8,2)
);
INSERT INTO appointments (patient_id, doctor_id, scheduled_at, status, diagnosis)
SELECT 1 + ((g * 7919) % 109) % 40,
       1 + (g * 11) % 30,
       TIMESTAMP '2025-01-06 09:00' + ((g * 37) % 300) * INTERVAL '1 day' + ((g * 7) % 16) * INTERVAL '30 minutes',
       st,
       CASE WHEN st = 'completed'
            THEN (ARRAY['Hypertension','Eczema','Fracture','Viral fever','Migraine','Sinusitis','Myopia','Back pain','Diabetes','Allergy'])[1 + g % 10] END
FROM generate_series(1, 150) g
CROSS JOIN LATERAL (SELECT CASE WHEN g > 135 THEN 'scheduled' WHEN g % 11 = 0 THEN 'cancelled'
                                WHEN g % 13 = 0 THEN 'no_show' ELSE 'completed' END AS st) s;
UPDATE appointments a SET fee_charged = d.fee
FROM doctors d WHERE d.doctor_id = a.doctor_id AND a.status = 'completed';

CREATE TABLE appointment_audit (
    audit_id        SERIAL PRIMARY KEY,
    appointment_id  INT NOT NULL,
    changed_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    changed_by      TEXT NOT NULL DEFAULT current_user,
    old_status      TEXT,
    new_status      TEXT
);
