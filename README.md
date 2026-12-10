# ClassOrbit — Multi-Tenant School & Coaching Management SaaS

ClassOrbit is a production-oriented, multi-tenant School & Coaching Management SaaS platform featuring a LinkedIn-inspired professional information architecture and a Microsoft Excel-inspired spreadsheet data interaction experience.

---

## 🌟 Key Highlights & Features (Scope V1)

### 1. Multi-Tenant Architecture & Strict Data Isolation
- **Tenant Isolation**: Every institutional resource (`AcademicSession`, `Class`, `Section`, `Student`, `FeeStructure`, `Payment`, `Receipt`) is strictly scoped by `tenantId`.
- **Backend Enforced**: Cross-tenant data access is rejected at the API & database level.
- **Tenant Self-Registration**: Any institution can register and self-onboard with automated scaffolding of classes, active sessions, and fee categories.

### 2. Role-Based Access Control (RBAC)
- **Principal / Director**: Full institutional management, academic sessions, classes & sections, fee configurations, financial reports, user management.
- **Accountant**: Fee collection desk, partial payments, receipt issuance, outstanding balance tracking, defaulter list, financial reports.
- **Teacher**: Student directory and class roster access.
- **Student**: Personal self-service portal, fee obligation breakdown, payment history, and receipt downloads.
- **Super Admin**: Platform-level tenant management and subscription tracking.
- **Fast Role Simulator**: Switch between any of the 4 institutional roles + Super Admin via the top navigation bar with a single click.

### 3. Excel-Inspired Spreadsheet Table Experience
- **Inline Cell Editing**: Double-click any student name or roll number to edit directly inside the grid with optimistic updates and backend persistence.
- **Sticky Column Headers**: Pinned headers with ascending/descending sort indicators.
- **Multi-Row Selection**: Checkbox selection with a floating sticky bottom action toolbar (`Promote Class`, `Archive`, `Export`, `Print`).
- **Advanced Filtering**: Class, Section, Fee Status (Paid, Partial, Unpaid), and Global Search.
- **Excel & Print Export**: Generate formatted `.xlsx` files or print directly with standard page breaks.

### 4. 10-Step Excel Student Import Engine
- **Download Standard Template**: Formatted `.xlsx` template with instructions and sample rows.
- **Spreadsheet Parsing**: Handles `.xlsx`, `.xls`, and `.csv` using SheetJS (`xlsx`).
- **Column Auto-Mapping**: Fuzzy matching maps user headers (`"Student Name"`, `"Father"`, `"Mobile No"`, `"Standard"`, `"Section"`) to canonical schema keys.
- **Data Cleansing & Validation**:
  - Preserves mobile numbers as strings (never drops leading zeros or corrupts scientific notation).
  - Normalizes dates from Excel serials and standard date formats.
  - Detects duplicate admission numbers against file and database.
  - Detects potential duplicate students (name + mobile combinations).
  - Displays row-by-row error reasons with red highlights and error report.
- **Transactional Bulk Commit**: Prisma `$transaction` guarantees atomicity across students, session enrollments, and fee structures.

### 5. Academic Sessions & Class/Section Lifecycle
- **Permanent Student Identity Rule**: Permanent student demographic records are strictly separated from session-specific enrollments.
- **Historical Preservation**: Promoting a student to another class or a new academic session records a new enrollment without overwriting historical records or past receipts.

### 6. Fee Management, Partial Payments & Receipts
- **Multi-Category Fee Structures**: Class-wise structures broken down by Tuition, Annual, Laboratory, and Examination fees.
- **Partial Payments**: Instant balance recalculation on partial installments.
- **Payment Methods**: Cash, UPI, Bank Transfer, and Cheque with transaction reference numbers.
- **Professional Printable Receipts**: High-fidelity invoice layout with institution header, student details, line-item breakdown, paid stamp, and `window.print()` / PDF support.

### 7. Real-Time Financial Reports & Analytics
- Calculated live from database transactions (no mock or hardcoded numbers).
- Gross expected revenue, realized collection, outstanding balance, and collection rate.
- Interactive Recharts monthly collection trends and payment method distribution.
- Defaulter list with contact details and balance due.

---

## 🔐 Demo Credentials (Instant Access)

| Role | Email | Password |
|---|---|---|
| **Principal (Apex School)** | `principal@apexschool.com` | `Principal@1234` |
| **Accountant (Apex School)** | `accountant@apexschool.com` | `Accountant@1234` |
| **Teacher (Apex School)** | `teacher@apexschool.com` | `Teacher@1234` |
| **Student (Aarav Sharma)** | `student.aarav@apexschool.com` | `Student@1234` |
| **Super Admin (Platform)** | `superadmin@classorbit.com` | `Admin@1234` |

*Tip: You can also use the 1-click quick role switcher in the top navigation bar or the 1-click buttons on the login screen.*

---

## 🛠 Tech Stack

- **Frontend**: Next.js 14 (App Router), TypeScript, Tailwind CSS, Lucide React, TanStack Table, Recharts, Framer Motion.
- **Backend**: Next.js API Routes (REST), Prisma ORM, Jose (JWT), BcryptJS.
- **Database**: SQLite (Zero-config local relational storage, ACID transactions, foreign keys, and indexes) / PostgreSQL compatible via `DATABASE_URL`.
- **Spreadsheet & PDF**: SheetJS (`xlsx`) for parsing, formatting, and template generation.

---

## 🚀 Running Locally

```bash
# 1. Install dependencies
npm install

# 2. Synchronize database schema
npx prisma db push

# 3. Seed sample tenants, classes, sessions, students, and receipts
node scripts/seed.mjs

# 4. Run automated tests (Authentication, Multi-tenancy, RBAC, Excel import, Financial math)
node --experimental-strip-types --test test/backend.test.mjs

# 5. Start development server
npm run dev
# Or build and start production server:
npm run build
npm start
```
