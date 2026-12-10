# DevTrack System Architecture

## 1. Security & Authentication Model
- **Invitation-Only Onboarding**: No public registration endpoint exists. Administrators create invitations (`POST /api/users`), which dispatch a hashed single-use token (`invitations` table).
- **Session Management**: Passwords are hashed with `bcrypt` (12 rounds). Login issues a JWT signed with `JWT_SECRET` stored in an `HttpOnly`, `SameSite=Lax` cookie (`devtrack_session`), backed by a revocable `sessions` table in PostgreSQL.
- **RBAC Matrix**:
  - `SUPER_ADMIN`: Full access, admin creation, system settings, audit logs.
  - `ADMIN`: Employee management, project/task management, proof review, reports, audit logs.
  - `TEAM_LEAD`: Assigned project management, task assignment, proof review, team analytics.
  - `DEVELOPER`: Assigned projects/tasks, progress updates, proof of work submission, daily logs, ideas.

## 2. Proof of Work State Machine
1. Developer creates draft or submits proof (`POST /api/tasks/:id/proofs`) with files (S3 or local) and/or external/GitHub links.
2. Submitting moves task to `UNDER_REVIEW` and notifies the Project Lead.
3. Lead/Admin reviews (`POST /api/proofs/:id/review`) with decision `APPROVED`, `CHANGES_REQUESTED`, or `REJECTED`.
4. **Immutability**: Once `APPROVED`, proof submissions cannot be edited or deleted (`403 PROOF_IMMUTABLE`).
5. **Completion Gate**: A task cannot transition to `COMPLETED` unless it has at least one `APPROVED` proof submission and all acceptance criteria are marked met.

## 3. GitHub Webhook Integration
- `POST /api/webhooks/github` verifies `X-Hub-Signature-256` using HMAC-SHA256 (`crypto.timingSafeEqual`).
- Parses `push`, `create` (branch), `pull_request`, and `pull_request_review` events.
- Automatically extracts task codes (e.g., `GCS-104`) from branch names, commit messages, and PR titles, linking them to `tasks` and `projects`.
