# Digital Notification History System (DNHS)

DNHS is a backend-first project that sends notifications and permanently records complete delivery history for audit, search, analytics, and compliance operations.

## Features

- JWT auth with `admin` / `user` roles
- Notification templates with variable placeholders (`{username}`, `{date}`)
- Multi-channel notification dispatch (`email`, `sms`, `push`, `inapp`)
- Status lifecycle: `queued`, `retried`, `sent`, `delivered`, `read`, `failed`
- Retry and fallback policy per event/channel
- Escalation for critical failures
- Advanced history filters (user/type/channel/status/date/text)
- Analytics endpoint for dashboard metrics
- Audit log table + API for compliance review
- Queue mode switch: in-process local queue or Redis-backed queue (`bullmq`)
- Backup and restore APIs for database resilience
- Masked payload output in history for privacy

## Environment

Copy `.env.example` to `.env` and edit values.

```bash
copy .env.example .env
```

- `PORT=4000`
- `JWT_SECRET=change-this-secret`
- `DB_FILE=./dnhs.db` (local) or `./data/dnhs.db` (Docker)
- `QUEUE_MODE=local` or `redis`
- `REDIS_URL=redis://redis:6379` (Docker) or `redis://127.0.0.1:6379` (local)

## Run Locally

```bash
npm install
npm run seed
npm start
```

Server: `http://localhost:4000`

## Demo Users

- Admin: `admin@dnhs.local` / `Admin@123`
- User: `student@dnhs.local` / `User@123`

## Main APIs

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/templates`
- `POST /api/templates` (admin)
- `GET /api/preferences/me`
- `PUT /api/preferences/me`
- `POST /api/notifications/send` (admin)
- `POST /api/notifications/:notificationId/mark-read`
- `GET /api/notifications/history`
- `GET /api/dashboard/analytics` (admin)
- `GET /api/dashboard/audit-logs` (admin)
- `GET /api/maintenance/backup/list` (admin)
- `POST /api/maintenance/backup/create` (admin)
- `POST /api/maintenance/backup/restore` (admin)

## Notes

- Channel integrations are mocked in `src/channels/` for academic/demo use.
- Replace adapters with real providers (SMTP, Twilio, FCM, WhatsApp) for production.
- `backup/restore` uses file-based snapshots. Restore triggers server restart after response.
