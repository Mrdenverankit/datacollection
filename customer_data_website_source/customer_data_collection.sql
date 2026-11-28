-- Customer Data Collection System
-- Beginner-friendly MySQL 8 project

CREATE DATABASE IF NOT EXISTS customer_data_collection
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE customer_data_collection;

-- One row per customer. Keep only the contact details your project needs.
CREATE TABLE IF NOT EXISTS customers (
  customer_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(30),
  city VARCHAR(100),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (customer_id),
  UNIQUE KEY uq_customers_email (email)
);

-- A customer can submit multiple survey / feedback records over time.
CREATE TABLE IF NOT EXISTS customer_responses (
  response_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  customer_id INT UNSIGNED NOT NULL,
  response_type ENUM('survey', 'feedback', 'inquiry') NOT NULL DEFAULT 'survey',
  response_text TEXT NOT NULL,
  collected_by VARCHAR(120) NOT NULL,
  consent_given BOOLEAN NOT NULL DEFAULT FALSE,
  collected_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (response_id),
  KEY ix_responses_customer_date (customer_id, collected_at),
  CONSTRAINT fk_responses_customer
    FOREIGN KEY (customer_id) REFERENCES customers (customer_id)
    ON UPDATE CASCADE
    ON DELETE CASCADE
);

-- Sample data uses fictional people and addresses.
INSERT INTO customers (full_name, email, phone, city) VALUES
  ('Aarav Mehta', 'aarav@example.com', '555-0101', 'Jaipur'),
  ('Maya Shah', 'maya@example.com', '555-0102', 'Pune'),
  ('Rohan Das', 'rohan@example.com', NULL, 'Kolkata');

INSERT INTO customer_responses
  (customer_id, response_type, response_text, collected_by, consent_given)
VALUES
  (1, 'survey', 'Would like more information about the student discount.', 'Student Name', TRUE),
  (1, 'feedback', 'The service was easy to use.', 'Student Name', TRUE),
  (2, 'inquiry', 'Asked about available product sizes.', 'Student Name', TRUE);

-- Example queries

-- 1. View all customers.
SELECT customer_id, full_name, email, phone, city, created_at
FROM customers
ORDER BY created_at DESC;

-- 2. View each response together with the customer's name and email.
SELECT r.response_id, c.full_name, c.email, r.response_type,
       r.response_text, r.collected_by, r.consent_given, r.collected_at
FROM customer_responses AS r
JOIN customers AS c ON c.customer_id = r.customer_id
ORDER BY r.collected_at DESC;

-- 3. Search customers by city.
SELECT customer_id, full_name, email, phone
FROM customers
WHERE city = 'Pune';

-- 4. Add a new customer (use their returned customer_id for their responses).
INSERT INTO customers (full_name, email, phone, city)
VALUES ('New Customer', 'new.customer@example.com', '555-0103', 'Delhi');

-- 5. Add a response for an existing customer; replace 1 with the right ID.
INSERT INTO customer_responses
  (customer_id, response_type, response_text, collected_by, consent_given)
VALUES
  (1, 'survey', 'Customer response goes here.', 'Student Name', TRUE);

-- 6. Update a customer's contact details.
UPDATE customers
SET phone = '555-0199', city = 'Mumbai'
WHERE customer_id = 1;

-- 7. Delete a response by its ID. Deleting a customer also removes their responses.
-- DELETE FROM customer_responses WHERE response_id = 1;
