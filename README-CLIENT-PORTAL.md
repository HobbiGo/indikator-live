# HANZ Indikator Analisis — Client Portal

This is an isolated client subscription layer. The existing market terminal and market-data routes are not changed.

## Added
- `/client.html`: individual registration, login, current subscription, monthly plans.
- `/admin.html`: admin-only client list and manual 30-day plan activation.
- `/api/client-auth`: registration, login, logout, session lookup.
- `/api/client-subscription`: plan and subscription lookup; admin client management.
- `database/migrations/001_hanz_client_subscriptions.sql`: users, plans, subscriptions, payments and audit tables.

## Required Vercel environment variables
- `DATABASE_URL`: Neon pooled connection string.
- `CLIENT_SESSION_SECRET`: random secret, at least 32 characters.

Do not put either secret in browser code or commit them to Git.

## Setup
1. Create/use a separate Neon branch for testing.
2. Run `database/migrations/001_hanz_client_subscriptions.sql` on that test database.
3. Set the two environment variables on a Vercel Preview environment.
4. Deploy this feature branch as a Preview and test registration/login.
5. Promote an account to admin manually in the database only after verifying its email:
   `UPDATE hanz_users SET role='admin' WHERE email='verified-admin@example.com';`
6. Visit `/admin.html` using that admin account.

## Important current limitations
- Payment gateway is intentionally not connected yet. A client cannot pay online or self-activate a paid subscription in this first slice.
- Admin activation is a manual internal control for testing, not proof of payment.
- Payment table is prepared for a later verified webhook integration.
- Before commercial launch, add rate limiting, email verification, password reset, privacy/terms, audit review and payment-webhook idempotency.
- Confirm Finnhub/Twelve Data commercial use and redistribution rights before charging clients for data access.
- Do not run this migration against production until tested on an isolated database branch.
