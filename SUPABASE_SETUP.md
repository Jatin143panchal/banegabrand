# BanegaBrand CRM — Supabase setup

Project: **joxgjpkuwwalxhxugejg**  
Dashboard: https://supabase.com/dashboard/project/joxgjpkuwwalxhxugejg

## 1. Environment (already in `.env`)

```env
VITE_SUPABASE_URL=https://joxgjpkuwwalxhxugejg.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_23lRl_2SZS5Fkxb7RoNQdQ_D9bUSIB_
```

Restart dev server after changing `.env`: `npm run dev`

## 2. Run database migrations

**Option A — Supabase CLI (recommended)**

```bash
npm install -g supabase
supabase login
cd ojasvin-crm-suite-main
supabase link --project-ref joxgjpkuwwalxhxugejg
supabase db push
```

**Option B — SQL Editor (one file, all migrations)**

```bash
npm run db:migrate:build
```

Then open [SQL Editor](https://supabase.com/dashboard/project/joxgjpkuwwalxhxugejg/sql/new), paste contents of `supabase/RUN_ALL_MIGRATIONS.sql`, and **Run**.

**Option C — SQL Editor (manual)**

Run each file in `supabase/migrations/` **in filename order** (oldest timestamp first).

## Staff accounts and email

For an existing project apply pending migrations in order, including
`20261201090000_secure_provisioning_and_mail.sql`. Disable public signup in hosted Auth settings.
For a new project, supply VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
CRM_OWNER_EMAIL and CRM_OWNER_PASSWORD securely in the shell environment and run
`npm run db:seed` once after migrating. Use a work mailbox you control and a unique
password of at least 16 characters. Existing accounts are never overwritten by this command.
Owners and admins can provision staff from Employees > Add Employee.

Deploy the frontend and the updated Edge Functions to the same project:

```sh
supabase functions deploy seed-users
supabase functions deploy send-email
supabase functions deploy send-onboarding-email
supabase functions deploy create-employee
supabase functions deploy update-employee-password
```

Configure RESEND_API_KEY and FROM_EMAIL as Edge Function secrets, or configure SMTP_USER,
SMTP_PASS, SMTP_HOST, SMTP_PORT and SMTP_FROM_EMAIL there. Custom email and onboarding require an owner or admin session. Staff can send a fixed
completion notice for their assigned completed tasks. Both share a limit of 60 attempts per user per clock hour.
The employee onboarding function accepts an employeeId and uses the Auth account email.

For installations that used legacy demo accounts, rotate their passwords, revoke their
sessions and review sign-in and mail-provider logs. Review existing staff membership
before enabling access. The migration preserves existing users.
