# 11 · Views, Functions, Procedures & Triggers

**Database:** `sql_views_functions` (a clinic)  
**Tables:** `doctors` (30), `patients` (40), `appointments` (150), `appointment_audit` (empty)  
**Topics:** `CREATE VIEW`, updatable views, `WITH CHECK OPTION`, materialized views + `REFRESH`, SQL functions, PL/pgSQL functions (IF, loops, RAISE), set-returning functions, `CREATE PROCEDURE` / `CALL`, triggers (BEFORE/AFTER, row-level), audit logs

## Views
1. Create a view `appointment_details` showing appointment id, date/time, patient name, doctor name, specialty, status and fee. Query it for all completed Cardiology visits.
2. Create a view `upcoming_appointments` (status = 'scheduled'). Then `UPDATE` a row *through the view*. Why does that work?
3. Recreate #2 `WITH CHECK OPTION` and try to update a row's status to `'completed'` through the view. What happens and why?
4. Create a view `doctor_stats`: per doctor → completed visits, no-shows, revenue, distinct patients.
5. Make a **materialized view** `monthly_revenue` (revenue per month per specialty). Insert a new completed appointment — does the materialized view change? Run `REFRESH MATERIALIZED VIEW`.

## Functions
6. SQL function `patient_age(birth DATE) RETURNS INT`. Use it to list patients with their age.
7. SQL function `doctor_revenue(p_doctor_id INT, p_from DATE, p_to DATE) RETURNS NUMERIC`.
8. PL/pgSQL function `age_group(birth DATE) RETURNS TEXT` → 'child' (<13), 'teen' (<20), 'adult' (<60), 'senior'. Count patients per group.
9. Set-returning function `patient_history(p_patient_id INT)` that `RETURNS TABLE(visit_at TIMESTAMP, doctor TEXT, diagnosis TEXT)`.
10. Function `next_free_slot(p_doctor_id INT, p_day DATE)` that loops over 30-minute slots between 09:00 and 17:00 and returns the first one with no appointment.
11. Add a parameter with a default value to a function, and call it with named arguments (`p_to => '2025-06-30'`).

## Procedures
12. Procedure `book_appointment(p_patient INT, p_doctor INT, p_at TIMESTAMP)` that raises an exception if the doctor already has an appointment at that time, else inserts it. `CALL` it twice with the same slot.
13. Procedure `complete_appointment(p_id INT, p_diagnosis TEXT)` that sets status, diagnosis and fee_charged (from the doctor's fee).

## Triggers
14. A trigger that logs every **status change** of an appointment into `appointment_audit` (old and new status). Change a few statuses and check the audit table.
15. A `BEFORE INSERT OR UPDATE` trigger that refuses appointments outside 09:00–17:00 or on Sundays.
16. A trigger that automatically fills `fee_charged` when an appointment becomes `completed` (if it isn't set).
17. List all triggers on `appointments` (`information_schema.triggers`) and disable/enable one (`ALTER TABLE … DISABLE TRIGGER`).

Answers: [`solutions.sql`](solutions.sql) — re-run `setup.sql` to reset.
