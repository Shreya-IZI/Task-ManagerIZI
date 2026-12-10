# DevTrack — Internal Software Development, Team Management & Proof of Work Platform

DevTrack is a production-ready, full-stack enterprise platform for engineering teams to manage projects, task assignments, **Proof of Work** evidence submissions, peer/lead reviews, daily work logs, technical ideas, GitHub activity, and performance analytics.

---

## Architecture Overview

- **Frontend (`frontend/`)**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, TanStack Query v5, Recharts, React Hook Form + Zod, Lucide icons.
  - **Developer Workspace** (`/dashboard`, `/tasks`, `/projects`, `/work-logs`, `/github-activity`, `/ideas`, `/notifications`, `/settings`)
  - **Admin Control Plane** (`/admin`, `/admin/users`, `/admin/projects`, `/admin/tasks`, `/admin/proof-reviews`, `/admin/reports`, `/admin/audit-logs`, `/admin/settings`)
- **Backend (`backend/`)**: Node.js, Express, TypeScript, Prisma ORM, Zod validation, Swagger/OpenAPI (`/api/docs`), Helmet, CORS, Rate Limiting, Multer, S3/Local storage, Nodemailer, PDFKit.
- **Database**: PostgreSQL 16 with full relational schema (28 tables), migrations, and append-only `activity_logs`.
- **Deployment (`docker/`)**: Dockerfiles for backend & frontend, Docker Compose (PostgreSQL, MinIO S3, Backend, Frontend, Nginx reverse proxy).

---

## Quick Start (Local Development)

### 1. Configure Environment
```bash
cp .env.example .env
cp .env.example backend/.env
```
Update `DATABASE_URL`, `JWT_SECRET`, `COOKIE_SECRET`, and integration keys (`GITHUB_WEBHOOK_SECRET`, `SMTP_*`, `S3_*`) in `.env`.

### 2. Install Dependencies
```bash
npm install
```

### 3. Run Database Migrations & Seed RBAC
```bash
npm run db:generate
npm run db:migrate -- --name init
npm run db:seed
```

### 4. Bootstrap Initial Super Admin (One-Time Secure Setup)
DevTrack never creates default public admin credentials. Create the first `SUPER_ADMIN` using:
```bash
npm run bootstrap:admin
```
Or non-interactively via environment variables:
```bash
BOOTSTRAP_ADMIN_NAME="Platform Admin" \
BOOTSTRAP_ADMIN_EMAIL="admin@company.internal" \
BOOTSTRAP_ADMIN_PASSWORD="StrongPassword!12345" \
npm run bootstrap:admin
```

### 5. Start Development Servers
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000/api`
- Swagger API Docs: `http://localhost:4000/api/docs`

---

## Testing & Verification

```bash
# Build both workspaces
npm run build

# Run backend unit & API integration tests + frontend component tests
npm run test
```

---

## Documentation

- [System Architecture & RBAC Matrix](docs/ARCHITECTURE.md)
- [Docker, Nginx & Production Deployment Guide](docs/DEPLOYMENT.md)
- [Development Progress Log](docs/PROGRESS.md)
