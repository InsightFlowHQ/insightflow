-- Solutions: 11 Views, functions, procedures & triggers  (database: sql_views_functions)
\c sql_views_functions

-- 1
CREATE OR REPLACE VIEW appointment_details AS
SELECT a.appointment_id, a.scheduled_at, p.name AS patient, d.name AS doctor,
       d.specialty, a.status, a.fee_charged
FROM appointments a
JOIN patients p USING (patient_id)
JOIN doctors  d USING (doctor_id);
SELECT * FROM appointment_details WHERE specialty = 'Cardiology' AND status = 'completed';

-- 2 (a simple single-table view is automatically updatable)
CREATE OR REPLACE VIEW upcoming_appointments AS
SELECT * FROM appointments WHERE status = 'scheduled';
UPDATE upcoming_appointments SET scheduled_at = scheduled_at + INTERVAL '1 day'
WHERE appointment_id = (SELECT MIN(appointment_id) FROM upcoming_appointments);

-- 3 fails: "new row violates check option for view" - the row would leave the view
CREATE OR REPLACE VIEW upcoming_appointments AS
SELECT * FROM appointments WHERE status = 'scheduled' WITH CHECK OPTION;
-- UPDATE upcoming_appointments SET status = 'completed' WHERE appointment_id = 140;

-- 4
CREATE OR REPLACE VIEW doctor_stats AS
SELECT d.doctor_id, d.name, d.specialty,
       COUNT(*) FILTER (WHERE a.status = 'completed') AS completed,
       COUNT(*) FILTER (WHERE a.status = 'no_show')   AS no_shows,
       COALESCE(SUM(a.fee_charged), 0)               AS revenue,
       COUNT(DISTINCT a.patient_id)                  AS patients
FROM doctors d LEFT JOIN appointments a USING (doctor_id)
GROUP BY d.doctor_id, d.name, d.specialty;
SELECT * FROM doctor_stats ORDER BY revenue DESC;

-- 5
CREATE MATERIALIZED VIEW monthly_revenue AS
SELECT DATE_TRUNC('month', a.scheduled_at)::date AS month, d.specialty, SUM(a.fee_charged) AS revenue
FROM appointments a JOIN doctors d USING (doctor_id)
WHERE a.status = 'completed'
GROUP BY 1, 2;
INSERT INTO appointments (patient_id, doctor_id, scheduled_at, status, fee_charged)
VALUES (1, 1, '2025-02-03 10:00', 'completed', 750);
SELECT * FROM monthly_revenue WHERE month = '2025-02-01';   -- unchanged
REFRESH MATERIALIZED VIEW monthly_revenue;
SELECT * FROM monthly_revenue WHERE month = '2025-02-01';   -- updated

-- 6
CREATE OR REPLACE FUNCTION patient_age(birth DATE) RETURNS INT
LANGUAGE sql STABLE AS $$ SELECT EXTRACT(YEAR FROM AGE(CURRENT_DATE, birth))::int $$;
SELECT name, birth_date, patient_age(birth_date) FROM patients;

-- 7
CREATE OR REPLACE FUNCTION doctor_revenue(p_doctor_id INT, p_from DATE, p_to DATE)
RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT COALESCE(SUM(fee_charged), 0) FROM appointments
    WHERE doctor_id = p_doctor_id AND status = 'completed'
      AND scheduled_at >= p_from AND scheduled_at < p_to + 1
$$;
SELECT name, doctor_revenue(doctor_id, '2025-01-01', '2025-12-31') FROM doctors;

-- 8
CREATE OR REPLACE FUNCTION age_group(birth DATE) RETURNS TEXT
LANGUAGE plpgsql STABLE AS $$
DECLARE a INT := patient_age(birth);
BEGIN
    IF a < 13 THEN RETURN 'child';
    ELSIF a < 20 THEN RETURN 'teen';
    ELSIF a < 60 THEN RETURN 'adult';
    ELSE RETURN 'senior';
    END IF;
END $$;
SELECT age_group(birth_date) AS grp, COUNT(*) FROM patients GROUP BY 1;

-- 9
CREATE OR REPLACE FUNCTION patient_history(p_patient_id INT)
RETURNS TABLE (visit_at TIMESTAMP, doctor TEXT, diagnosis TEXT)
LANGUAGE sql STABLE AS $$
    SELECT a.scheduled_at, d.name, a.diagnosis
    FROM appointments a JOIN doctors d USING (doctor_id)
    WHERE a.patient_id = p_patient_id AND a.status = 'completed'
    ORDER BY a.scheduled_at
$$;
SELECT * FROM patient_history(3);

-- 10
CREATE OR REPLACE FUNCTION next_free_slot(p_doctor_id INT, p_day DATE)
RETURNS TIMESTAMP LANGUAGE plpgsql STABLE AS $$
DECLARE slot TIMESTAMP := p_day + TIME '09:00';
BEGIN
    WHILE slot < p_day + TIME '17:00' LOOP
        IF NOT EXISTS (SELECT 1 FROM appointments
                       WHERE doctor_id = p_doctor_id AND scheduled_at = slot
                         AND status <> 'cancelled') THEN
            RETURN slot;
        END IF;
        slot := slot + INTERVAL '30 minutes';
    END LOOP;
    RETURN NULL;   -- fully booked
END $$;
SELECT next_free_slot(1, '2025-03-10');

-- 11
CREATE OR REPLACE FUNCTION doctor_revenue2(p_doctor_id INT, p_from DATE DEFAULT '2025-01-01', p_to DATE DEFAULT CURRENT_DATE)
RETURNS NUMERIC LANGUAGE sql STABLE AS $$ SELECT doctor_revenue(p_doctor_id, p_from, p_to) $$;
SELECT doctor_revenue2(5), doctor_revenue2(5, p_to => '2025-06-30');

-- 12
CREATE OR REPLACE PROCEDURE book_appointment(p_patient INT, p_doctor INT, p_at TIMESTAMP)
LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM appointments
               WHERE doctor_id = p_doctor AND scheduled_at = p_at AND status <> 'cancelled') THEN
        RAISE EXCEPTION 'Doctor % is already booked at %', p_doctor, p_at;
    END IF;
    INSERT INTO appointments (patient_id, doctor_id, scheduled_at, status)
    VALUES (p_patient, p_doctor, p_at, 'scheduled');
END $$;
CALL book_appointment(2, 3, '2025-12-15 11:00');
-- CALL book_appointment(4, 3, '2025-12-15 11:00');   -- raises the exception

-- 13
CREATE OR REPLACE PROCEDURE complete_appointment(p_id INT, p_diagnosis TEXT)
LANGUAGE sql AS $$
    UPDATE appointments a
    SET status = 'completed', diagnosis = p_diagnosis, fee_charged = d.fee
    FROM doctors d
    WHERE d.doctor_id = a.doctor_id AND a.appointment_id = p_id;
$$;
CALL complete_appointment(140, 'Common cold');

-- 14
CREATE OR REPLACE FUNCTION log_status_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO appointment_audit (appointment_id, old_status, new_status)
        VALUES (NEW.appointment_id, OLD.status, NEW.status);
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER appointments_status_audit
AFTER UPDATE OF status ON appointments
FOR EACH ROW EXECUTE FUNCTION log_status_change();
UPDATE appointments SET status = 'cancelled' WHERE appointment_id IN (141, 142);
SELECT * FROM appointment_audit;

-- 15
CREATE OR REPLACE FUNCTION check_opening_hours() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF EXTRACT(ISODOW FROM NEW.scheduled_at) = 7
       OR NEW.scheduled_at::time < TIME '09:00'
       OR NEW.scheduled_at::time >= TIME '17:00' THEN
        RAISE EXCEPTION 'Clinic is closed at % (open Mon-Sat 09:00-17:00)', NEW.scheduled_at;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER appointments_opening_hours
BEFORE INSERT OR UPDATE OF scheduled_at ON appointments
FOR EACH ROW EXECUTE FUNCTION check_opening_hours();
-- INSERT INTO appointments (patient_id, doctor_id, scheduled_at, status) VALUES (1, 1, '2025-12-14 10:00', 'scheduled'); -- Sunday

-- 16
CREATE OR REPLACE FUNCTION fill_fee() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status = 'completed' AND NEW.fee_charged IS NULL THEN
        SELECT fee INTO NEW.fee_charged FROM doctors WHERE doctor_id = NEW.doctor_id;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER appointments_fill_fee
BEFORE INSERT OR UPDATE ON appointments
FOR EACH ROW EXECUTE FUNCTION fill_fee();
UPDATE appointments SET status = 'completed' WHERE appointment_id = 143;
SELECT appointment_id, status, fee_charged FROM appointments WHERE appointment_id = 143;

-- 17
SELECT trigger_name, event_manipulation, action_timing
FROM information_schema.triggers WHERE event_object_table = 'appointments';
ALTER TABLE appointments DISABLE TRIGGER appointments_opening_hours;
ALTER TABLE appointments ENABLE TRIGGER appointments_opening_hours;
