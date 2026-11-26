# Task Progress

> Last updated: 2026-11-26 18:10 IST
> Note: The handoff prompt contained the placeholder `[Paste the original Codex prompt here]`, so remaining tasks were identified and completed from repository inspection, `git status`/`git diff`, `TODO.md`, and recent Codex changes.

## Completed Tasks
- **Previous Codex Refactoring & Performance Work (Verified Intact)**
  - Extracted lazy-loaded `TaskDetailDialog` (`src/components/TaskDetailDialog.tsx`), `TaskCalendarView` (`src/components/TaskCalendarView.tsx`), shared types (`src/lib/projectTasks.ts`), `useProjectRows` (`src/hooks/useProjectRows.ts`), `useProjectSchedules` (`src/hooks/useProjectSchedules.ts`), and `useMyProfile` (`src/hooks/useMyProfile.ts`) out of `src/pages/Projects.tsx`.
  - Scoped local caches (`projectSchedule.ts`, `Leads.tsx`, `useAdmin.ts`) and React Query `QueryClientProvider` per signed-in user (`src/App.tsx`).
  - Added sidebar route prefetching (`src/lib/sidebarPages.ts`, `src/components/CrmSidebar.tsx`), batched lead realtime merges (`src/lib/mergeLeadChanges.ts`), and Playwright E2E harness (`playwright.config.ts`, `playwright-fixture.ts`, `e2e/workspace.spec.ts`).
- **Live Dashboard & Leads Count Updates (`TODO.md` #1–#3)**
  - Updated `crm_dashboard_summary()` in `supabase/migrations/20261126110000_crm_dashboard_performance.sql` so `active_leads` excludes `stage = 'lost'` (`coalesce(business_status,'') IN ('','active') AND coalesce(stage,'') <> 'lost'`), and regenerated `supabase/RUN_ALL_MIGRATIONS.sql` via `npm run db:migrate:build`.
  - Restored 30s polling (`refetchInterval: 30_000`) in `src/hooks/useCrm.ts` (`useCrmQuery`) and `src/pages/AdminDashboard.tsx` (`summary`, `recent`).
  - Wired `["admin", "dashboard-summary"]`, `["admin", "leads"]`, and `["global_leads_cache"]` cache invalidations across lead and activity mutations in `src/pages/Leads.tsx`, `src/pages/TaskAssignment.tsx`, and `src/hooks/useCrm.ts`.
  - Checked off item `(3)` in `TODO.md`.
- **Expanded Playwright E2E Verification**
  - Updated `playwright.config.ts` with `reuseExistingServer: !process.env.CI`.
  - Added 2 new E2E tests in `e2e/workspace.spec.ts`:
    - Project Work Schedule (`Yes/No`, date window) triggering Admin automatic end-date pop-up (`Project Work End Date Reached`) and stopping work cleanly.
    - Admin Dashboard summary live refetching (`crm_dashboard_summary`) after mutating lead stage to `Lost`.

## Verification Results (Run After All Code Edits)
- `npx tsc -p tsconfig.app.json --noEmit` — passed (`TSC=0`)
- `npm test` (`vitest run`) — **12 test files passed, 43 tests passed**
- `npm run build` (`vite build`) — passed (`built in 7.95s`)
- Playwright E2E (`PLAYWRIGHT_CHANNEL=chrome`, `node node_modules/@playwright/test/cli.js test --reporter=list`) — **10 passed (16.7s)** in `e2e/workspace.spec.ts`

- **Complete Owner vs Admin RBAC Hierarchy**
  - Centralized RBAC rules in `src/lib/roles.ts` (`isOwnerRole`, `isPrivilegedRole`, `getAssignableRolesForCaller`, `canManageTargetAccount`, `canAssignTargetRole`, `canRemoveTargetRole`) and `src/hooks/useAdmin.ts` (`useIsOwner`).
  - Frontend enforcement across `src/components/AddEmployee.tsx`, `src/pages/AllUsers.tsx`, `src/pages/TeamRoles.tsx`, `src/pages/EmployeeDirectory.tsx`, and `src/lib/supabaseFallbacks.ts`: Admins can manage only standard employees and cannot create, edit, demote, remove, or reset passwords for Admin or Owner accounts; full governance belongs exclusively to the Owner.
  - Backend enforcement in Edge Functions (`supabase/functions/create-employee/index.ts`, `supabase/functions/update-employee-password/index.ts`) and database migration (`supabase/migrations/20261126120000_owner_rbac_hierarchy.sql`, rebuilt into `supabase/RUN_ALL_MIGRATIONS.sql`).
  - Added 7 new RBAC unit tests (`src/test/rbacHierarchy.test.ts`, `src/test/AddEmployee.test.tsx`, `src/test/supabaseFallbacks.test.ts`) and E2E test #10 (`e2e/workspace.spec.ts`).

## Pending / Optional Next Steps
- **Database Migration Push**: Apply the updated `supabase/migrations/20261126110000_crm_dashboard_performance.sql` (or `supabase/RUN_ALL_MIGRATIONS.sql`) to the live Supabase project (`supabase db push` or SQL Editor).
- **Custom Prompt Addendum**: If the previous Codex task had any additional instructions not pasted into `[Paste the original Codex prompt here]`, provide that prompt so any remaining specific scope can be implemented.
- **Pre-existing ESLint Cleanup**: `npm run lint` still reports pre-existing `@typescript-eslint/no-explicit-any` / `no-require-imports` errors across older files (`215 errors, 23 warnings`) outside this task's scope.

## Modified / Key Files (This Continuation Pass)
- `TASK_PROGRESS.md` (created & maintained)
- `TODO.md`
- `supabase/migrations/20261126110000_crm_dashboard_performance.sql`
- `supabase/RUN_ALL_MIGRATIONS.sql`
- `src/hooks/useCrm.ts`
- `src/pages/AdminDashboard.tsx`
- `src/pages/TaskAssignment.tsx`
- `src/pages/Leads.tsx`
- `playwright.config.ts`
- `e2e/workspace.spec.ts`
