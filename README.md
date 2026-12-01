# BloodLink — Emergency Blood Bank & Organ Matching Management System

**Connecting Lives Through Intelligent Blood and Organ Management**

BloodLink is a full-stack DBMS web application designed to support emergency blood inventory management, donor registration, hospital blood requests, blood allocation, and academic organ compatibility matching.

It demonstrates relational database design, SQL queries, PostgreSQL functions and triggers, transaction management, backend API development, authentication, role-based access control, and cloud deployment.

## Live Demo

**Application:** https://bloodlink-emergency-blood-organ-dbms.onrender.com

> Note: The application is hosted on Render's free instance, which may sleep after inactivity. The first request after a period of inactivity can take approximately 50 seconds or more to respond.

## Project Overview

BloodLink provides a centralized platform connecting blood banks, hospitals, donors, and authorized staff.

### Key Features

- **Administrator Dashboard:** Overview of system operations, users, hospitals, inventory and allocations.
- **Blood Inventory Management:** Track blood groups, components, availability, expiry dates and storage information.
- **Donor Management:** Maintain donor profiles, donation history and eligibility status.
- **Emergency Blood Requests:** Create, track and prioritize hospital blood requests.
- **Blood Allocation:** Allocate compatible blood units using transactional database operations.
- **Organ Donor Registry:** Manage organ donor information, consent and compatibility attributes.
- **Organ Recipient Registry:** Maintain recipient registration and waiting-list information.
- **Organ Compatibility Matching:** Academic compatibility scoring using ABO and HLA information.
- **Allocation History:** Track blood and organ allocation records.
- **DBMS Lab & Demo:** Demonstrate database tables, foreign keys, views, joins, aggregate queries, subqueries, triggers, functions, transactions and referential integrity.

### User Roles

| Role | Responsibilities |
|---|---|
| Administrator | System administration and complete operational access |
| Blood Bank Staff | Donor, inventory, request and allocation operations |
| Hospital Staff | Hospital-specific requests and authorized inventory access |

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Styling | Tailwind CSS v4 |
| Icons | Lucide React |
| Backend | Node.js, Express.js |
| Database | PostgreSQL |
| Database Driver | node-postgres (`pg`) |
| Authentication | scrypt password hashing, HMAC-SHA256 bearer token authentication |
| Security | Role-based access control, input validation, CSRF protection and security headers |
| Build Tool | Vite |
| Package Manager | Bun |
| Hosting | Render |
| Cloud Database | Neon PostgreSQL |
| Version Control | Git and GitHub |

## System Architecture

The application follows a full-stack client-server architecture.

1. React frontend provides the user interface.
2. Express backend handles authentication, authorization and API requests.
3. PostgreSQL stores application records and enforces relational integrity.
4. PostgreSQL functions, views and triggers implement database operations and business rules.
5. Render hosts the application, while Neon provides the cloud PostgreSQL database.

## PostgreSQL Database Design

The database contains **12 normalized relational tables designed around Third Normal Form (3NF)**.

| Table | Purpose |
|---|---|
| `hospitals` | Partner hospitals and emergency contact information |
| `users` | Staff accounts, credentials and role assignments |
| `donors` | Blood donor profiles and eligibility information |
| `donations` | Blood donation collection records |
| `blood_inventory` | Blood units, components, expiry dates and storage details |
| `blood_requests` | Hospital blood requests and fulfillment information |
| `blood_allocations` | Transactional allocation of blood units |
| `organ_donors` | Organ donor registry and compatibility attributes |
| `organ_recipients` | Organ recipient registry and waiting-list information |
| `organ_matches` | Donor-recipient compatibility results |
| `organ_allocations` | Organ allocation records |
| `audit_logs` | JSONB-based audit history |

### Database Concepts Implemented

- Primary keys and foreign keys.
- UNIQUE, NOT NULL and CHECK constraints.
- Composite foreign-key constraints.
- Database indexes.
- One-to-one and one-to-many relationships.
- INNER JOIN and LEFT JOIN operations.
- GROUP BY and HAVING clauses.
- Correlated subqueries.
- Aggregate functions.
- PostgreSQL views.
- PL/pgSQL functions.
- Database triggers.
- Transactions and rollback.
- Referential integrity enforcement.

## PostgreSQL Views

The project implements five PostgreSQL views:

1. `vw_blood_inventory_summary` — Aggregated inventory and stock information.
2. `vw_emergency_request_queue` — Emergency requests with hospital and availability details.
3. `vw_donor_donation_summary` — Donor donation history and aggregate statistics.
4. `vw_allocation_ledger` — Joined blood allocation records and related information.
5. `vw_organ_matching_board` — Donor-recipient matching information.

## Database Functions and Triggers

### Functions

- `fn_is_abo_compatible`
- `fn_check_donor_eligibility`
- `fn_calculate_organ_compatibility`
- `fn_allocate_blood_unit`

### Triggers

- Automatic `updated_at` timestamp maintenance.
- Donor cooldown synchronization after donation insertion.
- Prevention of allocation of expired blood units.
- JSONB-based audit logging.

## SQL Source Files

All database scripts are organized in the `/database` directory.

| File | Description |
|---|---|
| `database/schema.sql` | Table definitions, constraints and indexes |
| `database/views.sql` | Five PostgreSQL views |
| `database/functions.sql` | PL/pgSQL functions |
| `database/triggers.sql` | Database triggers and audit operations |
| `database/migrations/001_fix_organ_compatibility_and_integrity.sql` | Compatibility function and composite integrity corrections |
| `database/seed.sql` | Fictional sample data for disposable development databases only |
| `database/init.ts` | Database initialization utility |

## DBMS Demonstration

The application includes a **DBMS Lab & Demo** section to demonstrate practical database concepts.

### 1. Tables and Foreign Keys
- Inspect database tables and constraints using PostgreSQL information schema queries.
- Demonstrate primary keys and foreign-key relationships.

### 2. PostgreSQL Views
- Execute queries against all five database views.
- Observe joined and aggregated results.

### 3. Joins, Aggregates and Subqueries
- Multi-table JOIN operations.
- GROUP BY and HAVING queries.
- Correlated subqueries.
- Aggregate calculations.

### 4. Triggers and Functions
- Demonstrate automatic donor cooldown updates after donation insertion
