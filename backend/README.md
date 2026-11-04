# IDEAHUB backend

A minimal Flask backend for the IDEAHUB project. The health endpoint is
available at `http://127.0.0.1:5000/api/health`.

## Run on Windows

Open PowerShell in the project root and run these steps. The existing
`backend\.venv` is reused; do not recreate it.

1. Create your local environment file from the example:

   ```powershell
   Copy-Item backend\.env.example backend\.env
   notepad backend\.env
   ```

   Enter your MySQL password in `MYSQL_PASSWORD` in Notepad, then save and
   close it. Do not share or commit `backend\.env`.

2. Create the database using MySQL Workbench: open
   `backend\sql\create_database.sql` and execute it. This script creates only
   the `ideahub` database, not tables.

3. Install the backend dependencies into the existing virtual environment:

   ```powershell
   .\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
   ```

4. Start Flask:

   ```powershell
   .\backend\.venv\Scripts\python.exe backend\app.py
   ```

5. In a second PowerShell window, check the database connection:

   ```powershell
   Invoke-RestMethod http://127.0.0.1:5000/api/db-health
   ```

   A successful response has `status: ok`. On failure, the endpoint returns
   HTTP 503 with a generic message; the detailed connector error is in the
   Flask terminal. The existing health endpoint remains available at
   `http://127.0.0.1:5000/api/health`. Stop Flask with `Ctrl+C`.
