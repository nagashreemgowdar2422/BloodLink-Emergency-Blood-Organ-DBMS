# BloodLink — Emergency Blood Bank & Organ Matching Management System

**Connecting Lives Through Intelligent Blood and Organ Management**

BloodLink is a full-stack DBMS web application designed to support emergency blood inventory management, donor registration, hospital blood requests, blood allocation, and academic organ compatibility matching.

The project demonstrates relational database design, PostgreSQL queries, functions, triggers, transaction management, backend API development, authentication, role-based access control, and cloud deployment.

## Live Demo

**Application:** https://bloodlink-emergency-blood-organ-dbms.onrender.com

> **Hosting note:** BloodLink is hosted on Render's free instance. The service may sleep after inactivity, so the first request after a period of inactivity may take approximately 50 seconds or longer.

## Project Overview

BloodLink provides a centralized platform connecting blood banks, hospitals, donors, and authorized staff.

### Key Features

- **Administrator Dashboard:** Overview of system operations, users, hospitals, inventory, and allocations.
- **Blood Inventory Management:** Track blood groups, components, availability, expiry dates, and storage information.
- **Donor Management:** Maintain donor profiles, donation history, and eligibility status.
- **Emergency Blood Requests:** Create, track, and prioritize hospital blood requests.
- **Blood Allocation:** Allocate compatible blood units using transactional database operations.
- **Organ Donor Registry:** Manage organ donor information, consent, and compatibility attributes.
- **Organ Recipient Registry:** Maintain recipient registration and waiting-list information.
- **Organ Compatibility Matching:** Academic compatibility scoring using ABO and HLA information.
- **Allocation History:** Track blood and organ allocation records.
- **DBMS Lab & Demo:** Demonstrate database tables, foreign keys, views, joins, aggregate queries, subqueries, triggers, functions, transactions, and referential integrity.

### User Roles

| Role | Responsibilities |
|---|---|
| Administrator | System administration and complete operational access |
| Blood Bank Staff | Donor, inventory, request, and allocation operations |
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
| Security | Role-based access control, input validation, CSRF protection, security headers |
| Build Tool | Vite |
| Package Manager | Bun |
| Hosting | Render |
| Cloud Database | Neon PostgreSQL |
| Version Control | Git and GitHub |

## System Architecture

BloodLink follows a full-stack client-server architecture:

1. **React frontend:** Provides the user interface and dashboard.
2. **Express backend:** Handles authentication, authorization, and API requests.
3. **PostgreSQL database:** Stores application records and enforces relational integrity.
4. **Database logic:** PostgreSQL functions, views, and triggers implement database operations and business rules.
5. **Cloud deployment:** Render hosts the application, while Neon provides the cloud PostgreSQL database.

## PostgreSQL Database Design

The database contains **12 relational tables** designed around normalized relational database principles, targeting Third Normal Form (3NF).

| Table | Purpose |
|---|---|
| `hospitals` | Partner hospitals and emergency contact information |
| `users` | Staff accounts, credentials, and role assignments |
| `donors` | Blood donor profiles and eligibility information |
| `donations` | Blood donation collection records |
| `blood_inventory` | Blood units, components, expiry dates, and storage details |
| `blood_requests` | Hospital blood requests and fulfillment information |
| `blood_allocations` | Transactional allocation of blood units |
| `organ_donors` | Organ donor registry and compatibility attributes |
| `organ_recipients` | Organ recipient registry and waiting-list information |
| `organ_matches` | Donor-recipient compatibility results |
| `organ_allocations` | Organ allocation records |
| `audit_logs` | JSONB-based audit history |

### Database Concepts Implemented

- Primary keys and foreign keys
- UNIQUE, NOT NULL, and CHECK constraints
- Composite foreign-key constraints
- Database indexes
- One-to-one and one-to-many relationships
- INNER JOIN and LEFT JOIN operations
- GROUP BY and HAVING clauses
- Correlated subqueries
- Aggregate functions
- PostgreSQL views
- PL/pgSQL functions
- Database triggers
- Transactions and rollback
- Referential integrity enforcement

## PostgreSQL Views

The project implements five PostgreSQL views:

| View | Description |
|---|---|
| `vw_blood_inventory_summary` | Aggregated inventory and stock information |
| `vw_emergency_request_queue` | Emergency requests with hospital and availability details |
| `vw_donor_donation_summary` | Donor donation history and aggregate statistics |
| `vw_allocation_ledger` | Joined blood allocation records and related information |
| `vw_organ_matching_board` | Donor-recipient matching information |

## Database Functions and Triggers

### Functions

- `fn_is_abo_compatible`
- `fn_check_donor_eligibility`
- `fn_calculate_organ_compatibility`
- `fn_allocate_blood_unit`

### Triggers

- Automatic `updated_at` timestamp maintenance
- Donor cooldown synchronization after donation insertion
- Prevention of allocation of expired blood units
- JSONB-based audit logging

## SQL Source Files

All database scripts are organized in the `/database` directory.

| File | Description |
|---|---|
| `database/schema.sql` | Table definitions, constraints, and indexes |
| `database/views.sql` | Five PostgreSQL views |
| `database/functions.sql` | PL/pgSQL functions |
| `database/triggers.sql` | Database triggers and audit operations |
| `database/migrations/001_fix_organ_compatibility_and_integrity.sql` | Compatibility function and composite integrity corrections |
| `database/seed.sql` | Fictional sample data for disposable development databases only |
| `database/init.ts` | Database initialization utility |

> **Database safety:** `database/seed.sql` contains destructive reset operations. Never execute it against the live or production database. Use only with a disposable development database.

## DBMS Demonstration

The application includes a **DBMS Lab & Demo** section to demonstrate practical database concepts.

### 1. Tables and Foreign Keys

- Inspect database tables and constraints using PostgreSQL information schema queries.
- Demonstrate primary keys and foreign-key relationships.

### 2. PostgreSQL Views

- Execute queries against all five database views.
- Observe joined and aggregated results.

### 3. Joins, Aggregates, and Subqueries

- Multi-table JOIN operations
- GROUP BY and HAVING queries
- Correlated subqueries
- Aggregate calculations

### 4. Triggers and Functions

- Demonstrate automatic donor cooldown updates after donation insertion.
- Show database-maintained timestamps.
- Demonstrate allocation validation and audit logging.
- Execute PostgreSQL business functions.

### 5. Transactions

- Demonstrate transactional blood allocation.
- Maintain inventory consistency during allocation.
- Demonstrate rollback behavior when an operation fails.

## Local Development Setup

### Prerequisites

- Node.js 22 or compatible version
- Bun
- PostgreSQL database (local or Neon)
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/nagashreemgowdar2422/BloodLink-Emergency-Blood-Organ-DBMS.git
cd BloodLink-Emergency-Blood-Organ-DBMS
```

### 2. Install Dependencies

```bash
bun install
```

### 3. Configure Environment Variables

Create a `.env` file in the project root using `.env.example` as a reference.

Configure the required variables:

```env
DATABASE_URL=your_postgresql_connection_string
SESSION_SECRET=your_long_random_secret
APP_URL=http://localhost:3000
```

Use your own secure values. Never commit `.env` files, passwords, database URLs, or session secrets to GitHub.

### 4. Database Setup

Use the SQL files in the `/database` directory to understand and initialize a fresh development database.

The database schema, views, functions, triggers, and migrations are provided as separate scripts.

**Important:** Review initialization scripts before executing them. Do not run destructive seed or reset operations against an existing database.

### 5. Run the Application

Start the development server:

```bash
bun run dev
```

Build the application:

```bash
bun run build
```

Start the production server:

```bash
npm start
```

Refer to `package.json` for the available project scripts.

## Deployment

BloodLink is deployed using:

- **Frontend and backend hosting:** Render
- **Managed PostgreSQL database:** Neon

The deployed application uses environment variables configured through the Render dashboard.

### Render Configuration

| Setting | Value |
|---|---|
| Build Command | `NODE_ENV=development bun install --frozen-lockfile && bun run build` |
| Start Command | `npm start` |
| Runtime | Node.js |
| Database | Neon PostgreSQL |

Required environment variables should be configured securely in the hosting dashboard. Do not store production credentials in source code.

## Security Features

- Password hashing using scrypt
- HMAC-SHA256 token authentication
- Role-based authorization
- Input validation and sanitization
- CSRF and origin validation
- Security response headers
- Login rate limiting
- Database transaction handling
- Restricted database operations

## Academic Scope and Disclaimer

BloodLink is developed as an academic DBMS mini-project to demonstrate database management, relational integrity, backend development, and workflow automation.

The organ compatibility feature is an educational simulation based on selected compatibility attributes. It is **not clinically validated** and must not be used to make real medical, transplant, or emergency allocation decisions.

All demonstration records should be treated as fictional sample data.

## Future Enhancements

- SMS-based emergency request notifications
- Advanced inventory forecasting
- Hospital network integration
- Improved reporting and analytics
- More comprehensive automated testing
- Enhanced offline support

## Project Information

**Project:** BloodLink — Emergency Blood Bank & Organ Matching Management System  
**Category:** DBMS Mini Project  
**Database:** PostgreSQL  
**Deployment:** Render + Neon  
**Repository:** [BloodLink on GitHub](https://github.com/nagashreemgowdar2422/BloodLink-Emergency-Blood-Organ-DBMS)

---

*Built to demonstrate how database management systems can support organized emergency blood and organ management workflows.*
