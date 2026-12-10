# DevTrack Deployment & Operations Guide

## 1. Docker Compose Stack
The `docker/docker-compose.yml` file provisions:
- `postgres` (PostgreSQL 16 Alpine with healthcheck)
- `minio` (S3-compatible object storage for Proof of Work evidence)
- `backend` (Node.js 22 + Express + Prisma auto-migration on boot)
- `frontend` (Static Vite production build served by Nginx)
- `nginx` (Reverse proxy routing `/api/` and `/uploads/` to backend and `/` to frontend)

### Start the Full Stack
```bash
cd docker
docker compose --env-file ../.env up -d --build
```

For production resource limits and TLS ports:
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file ../.env up -d --build
```

## 2. Database Backup & Restoration
### Backup
```bash
docker exec devtrack-postgres pg_dump -U devtrack devtrack > backup_$(date +%Y%m%d_%H%M%S).sql
```
### Restore
```bash
cat backup_file.sql | docker exec -i devtrack-postgres psql -U devtrack -d devtrack
```

## 3. Production Checklist
- Set `NODE_ENV=production`.
- Generate strong 32+ character `JWT_SECRET` and `COOKIE_SECRET`.
- Configure `GITHUB_WEBHOOK_SECRET` and point GitHub repository webhooks to `https://your-domain/api/webhooks/github`.
- Configure `SMTP_*` variables for email notifications.
- Configure TLS termination on Nginx (port 443).
