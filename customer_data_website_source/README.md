# Fieldnotes: Student Customer Research

A student project website for collecting customer profiles, surveys, feedback, and inquiries in MySQL.

## Start the website

1. Make sure MySQL Server is running.
2. The project uses the `customer_data_collection` database. If you have not created its tables yet, run `customer_data_collection.sql` in MySQL Workbench. The file also inserts fictional sample data, so run it only once.
3. Copy `.env.example` to `.env` and set your local MySQL password in `.env`. The website reads its connection settings from `.env`.
4. Start the app:

   ```powershell
   npm.cmd install
   npm.cmd run dev
   ```

5. Open `http://127.0.0.1:5173`.

The form stores one customer profile per email and adds each survey, feedback, or inquiry as a dated response. It requires the student to confirm permission before saving.

## MySQL tables

- `customers`: name, email, optional phone and city.
- `customer_responses`: response text, type, student who collected it, consent, and date.

In MySQL Workbench, inspect the saved data with:

```sql
SELECT * FROM customer_data_collection.customers;
SELECT * FROM customer_data_collection.customer_responses;
```
