# BloodLink — Emergency Blood Bank & Organ Matching Management System

**Connecting Lives Through Intelligent Blood and Organ Management**

BloodLink is a full-stack DBMS web application built with **React + TypeScript + Tailwind CSS**, **Node.js + Express**, and a normalized **PostgreSQL** relational database (12 tables in 3NF).

> **Academic Disclaimer:** The organ compatibility scoring module (`fn_calculate_organ_compatibility`) is an academic DBMS simulation only. It is not a clinically validated organ-allocation system. All real clinical decisions must be made by qualified medical professionals.

---

## Architecture & Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend:** Node.js, Express, REST APIs, `scrypt` password hashing, HMAC-SHA256 bearer token auth, role-based access control (`Administrator`, `Blood Bank Staff`, `Hospital Staff`)
- **Database:** PostgreSQL (`pg` pool with parameterized SQL queries, transactions, views, PL/pgSQL functions, triggers, and `CHECK` / `FOREIGN KEY` constraints)

---

## PostgreSQL Schema (12 Normalized 3NF Tables)

1. `hospitals` — Partner hospitals and emergency contacts
2. `users` — Staff accounts with hashed passwords and RBAC roles
3. `donors` — Blood donor registry with weight, blood group, and eligibility tracking
4. `donations` — Individual collection records linked to donors and staff
5. `blood_inventory` — Blood units, components, expiry dates, storage locations, and status
6. `blood_requests` — Hospital blood requests with urgency levels and fulfillment counts
7. `blood_allocations` — Transactional mapping between requests, blood units, and hospitals
8. `organ_donors` — Organ donor registry with consent verification and HLA-A/B/DR typing
9. `organ_recipients` — Waitlist patients with required organ, urgency, and HLA profile
10. `organ_matches` — Scored donor-recipient pairs with compatibility explanations
11. `organ_allocations` — Confirmed organ allocation records
12. `audit_logs` — Trigger-generated and API-generated JSONB change history

### SQL Script Files (`/database`)
- `database/schema.sql` — 12 tables, PKs, FKs, UNIQUE, NOT NULL, CHECK constraints, indexes
- `database/views.sql` — 5 PostgreSQL views (`vw_blood_inventory_summary`, `vw_emergency_request_queue`, `vw_donor_donation_summary`, `vw_allocation_ledger`, `vw_organ_matching_board`)
- `database/functions.sql` — `fn_is_abo_compatible`, `fn_check_donor_eligibility`, `fn_calculate_organ_compatibility`, `fn_allocate_blood_unit`
- `database/triggers.sql` — Auto `updated_at`, post-donation donor cooldown sync, expired-unit allocation guard (`BEFORE INSERT`), and JSONB audit triggers
- `database/migrations/001_fix_organ_compatibility_and_integrity.sql` — Idempotent, non-destructive migration updating `fn_calculate_organ_compatibility` and enforcing composite FK invariants (applied separately; not executed by `database/init.ts`)
- `database/seed.sql` — Fictional `[SAMPLE]` records for disposable local development only (destructive `TRUNCATE ... RESTART IDENTITY CASCADE`; sample user accounts are seeded inactive and cannot be used to log in)

---

## Database Setup (Free PostgreSQL)

> **WARNING — Destructive Seed Script:** `database/seed.sql` is destructive and executes `TRUNCATE TABLE ... RESTART IDENTITY CASCADE`, permanently erasing all existing data and resetting identity sequences. It must **only** be used with a disposable, freshly created local development database. **Never** run `database/seed.sql` (or `npm run db:setup` without `-- --schema-only`) against the existing Neon database or any database containing records that must be preserved.

### Option A: Free Cloud PostgreSQL (Neon or Supabase)
1. Create a free PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com).
2. Copy your PostgreSQL connection string (`postgresql://<user>:<password>@<host>:5432/<dbname>?sslmode=require`).

### Option B: Local PostgreSQL
1. Ensure PostgreSQL 15+ is installed and running locally.
2. Create a fresh disposable local database:
   ```sql
   CREATE DATABASE bloodlink;
   ```
3. Connection string:
   ```text
   postgresql://<user>:<password>@localhost:5432/bloodlink
   ```

---

## Local Development Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your local values (leave secrets out of version control):
   ```env
   DATABASE_URL="postgresql://<user>:<password>@<host>:5432/bloodlink?sslmode=require"
   PGSSLMODE=require
   DONATION_COOLDOWN_DAYS=90
   SESSION_SECRET=
   ```
   *(Generate a 32+ character `SESSION_SECRET` with `openssl rand -hex 32`. For local PostgreSQL without SSL, set `PGSSLMODE=disable`.)*

3. **Initialize PostgreSQL schema, views, functions, and triggers (`tsx database/init.ts`):**
   - **Schema only (`--schema-only` supported by `database/init.ts`, skips `seed.sql`):**
     ```bash
     npm run db:setup -- --schema-only
     ```
     Executes in order: `database/schema.sql` → `database/views.sql` → `database/functions.sql` → `database/triggers.sql` (non-destructive; does **not** run `database/seed.sql`).
   - **Full disposable local setup (includes destructive `seed.sql`):**
     ```bash
     npm run db:setup
     ```
     Executes in order: `database/schema.sql` → `database/views.sql` → `database/functions.sql` → `database/triggers.sql` → `database/seed.sql` (`TRUNCATE TABLE ... RESTART IDENTITY CASCADE`).
   - *(Note: `database/init.ts` does not execute `database/migrations/001_fix_organ_compatibility_and_integrity.sql`. On a newly created database, run that migration file manually via `psql` after schema initialization if desired, or run all SQL files manually in `psql` in order: `schema.sql` → `views.sql` → `functions.sql` → `triggers.sql` → `migrations/001_fix_organ_compatibility_and_integrity.sql`, and optionally `seed.sql` on a disposable local database only.)*

   **Note on Sample Seed Accounts:** The sample user rows in `database/seed.sql` are seeded inactive (`is_active = FALSE`) with `DISABLED_PLACEHOLDER_HASH_NOT_FOR_LOGIN` and **cannot be used to log in**. No default credentials or reusable password hashes are provided.

4. **Available `package.json` scripts & starting the server:**
   - Start full-stack development server (port 3000, runs `tsx server.ts`):
     ```bash
     npm run dev
     ```
   - Type-check TypeScript (`tsc --noEmit`):
     ```bash
     npm run lint
     ```
   - Build frontend bundle (`vite build`):
     ```bash
     npm run build
     ```
   - Start production server (`node server.ts`):
     ```bash
     npm start
     ```
   Open `http://localhost:3000`.

---

## DBMS Professor Review Checklist

Navigate to **DBMS Lab & Demo** inside the dashboard to demonstrate:
- **Tables & Foreign Keys:** Live query against `information_schema.tables` and `table_constraints`.
- **Views:** Execute live `SELECT * FROM vw_*` across all 5 PostgreSQL views.
- **Joins, Aggregates & Subqueries:** Run multi-table joins, `GROUP BY ... HAVING`, and correlated subqueries with execution time.
- **Triggers & Functions:** Record a donation to watch `trg_after_donation_insert` sync cooldown status and `audit_logs`.
- **Transactions & Rollback:** Click **Run Live Rollback Simulation** to execute `BEGIN` → preliminary write → intentional trigger failure → `ROLLBACK` → verify zero partial mutation.
- **Referential Integrity:** Click **Test Foreign Key Protection** to verify PostgreSQL error `23503` (`ON DELETE RESTRICT`) blocks deleting a hospital with dependent requests.

---

## Free GitHub & Deployment Guide

1. **Push to GitHub:**
   ```bash
   git init
   git add .
   git commit -m "Initial commit: BloodLink PostgreSQL DBMS application"
   git branch -M main
   git remote add origin https://github.com/<your-username>/bloodlink.git
   git push -u origin main
   ```
   *(`.env` is already ignored by `.gitignore`; never commit database credentials.)*

2. **Deploy Backend + Frontend on a Node.js Host (e.g., Render Web Service):**
   - Connect your GitHub repository.
   - **Build Command:** `npm install && npm run build` *(executes `vite build`)*
   - **Start Command:** `npm start` *(executes `node server.ts` as defined in `package.json`; requires Node.js 22.18+ where native TypeScript type-stripping is enabled by default)*
   - **Environment Variables:**
     - `NODE_ENV=production`
     - `DATABASE_URL=<your PostgreSQL connection URI>`
     - `PGSSLMODE=require`
     - `SESSION_SECRET=<32+ character cryptographic secret>`
     - `DONATION_COOLDOWN_DAYS=90`
