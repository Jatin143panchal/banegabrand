import { expect, test, type Page } from "@playwright/test";

const userId = "10000000-0000-4000-8000-000000000001";
const now = "2026-11-26T08:00:00Z";
const projects = Array.from({ length: 25 }, (_, i) => ({
  id: "20000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
  project_id: "BB-" + (i + 1), name: "Demo project " + (i + 1), status: "active",
  created_at: now, updated_at: now, priority: "medium", current_stage: "brand_identity",
}));

async function mockWorkspace(page: Page, leads: Record<string, unknown>[] = [{ id: userId, name: "Demo lead", created_at: now, stage: "new", status: "new" }]) {
  const reads: URL[] = [];
  const writes: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.routeWebSocket("ws://127.0.0.1:54321/**", () => {});
  await page.addInitScript(({ id }) => {
    const user = { id, email: "crm@example.test", aud: "authenticated", user_metadata: {}, app_metadata: {} };
    const expires_at = Math.floor(Date.now() / 1000) + 3600;
    const token = [btoa('{"alg":"HS256","typ":"JWT"}'), btoa(JSON.stringify({ sub: id, exp: expires_at })), "dummy"].join(".");
    localStorage.setItem("sb-127-auth-token", JSON.stringify({
      user, expires_at, expires_in: 3600, access_token: token, refresh_token: "mock-refresh", token_type: "bearer",
    }));
  }, { id: userId });
  await page.route("http://127.0.0.1:54321/**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    const table = url.pathname.split("/").pop();
    if (req.method() === "GET") reads.push(url);
    else if (!["OPTIONS", "HEAD"].includes(req.method())) writes.push(req.method() + " " + table);
    let rows: unknown = [];
    if (table === "user_roles") rows = [{ role: "admin", user_id: userId }];
    if (table === "crm_dashboard_summary") rows = { total_leads: 1, assigned_leads: 0, active_leads: 1, no_go_leads: 0, done_leads: 0, total_tasks: 0, completed_tasks: 0, pipeline: 0, won_revenue: 0, open_deals: 0, by_employee: {} };
    if (table === "employee_assigned_lead_totals") rows = {};
    if (table === "projects") {
      const id = url.searchParams.get("id")?.slice(3);
      const code = url.searchParams.get("project_id")?.slice(3);
      rows = projects.filter(project => (!id || project.id === id) && (!code || project.project_id === code));
    }
    if (table === "leads") rows = leads;
    if (table === "project_documents") rows = [{
      id: "doc-1", folder: "Other", project_id: projects[0].id, file_name: "Brief.pdf", file_type: "application/pdf", created_at: now,
    }];
    await route.fulfill({ json: rows, headers: { "Content-Range": Array.isArray(rows) && rows.length ? "0-" + (rows.length - 1) + "/" + rows.length : "*/0" } });
  });
  return { reads, writes, errors };
}

test("project list and details reuse data, with secondary tables loaded on demand", async ({ page }) => {
  const { reads, writes, errors } = await mockWorkspace(page);
  await page.goto("/projects");
  await expect(page.getByRole("row").filter({ hasText: "Demo project" })).toHaveCount(24);
  const cardAssigneeReads = () => reads.filter(url => url.pathname.endsWith("/project_tasks") && url.searchParams.has("assigned_to_email")).length;
  const onboardingReads = () => reads.filter(url => url.pathname.endsWith("/project_notes") && url.searchParams.get("title")?.includes("Onboarding Email")).length;
  expect(cardAssigneeReads()).toBe(0);
  expect(onboardingReads()).toBe(0);
  await page.getByRole("button", { name: "Cards", exact: true }).click();
  await expect.poll(cardAssigneeReads).toBe(1);
  await expect.poll(onboardingReads).toBe(1);
  await page.getByRole("button", { name: "Sheet Overview", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByText("Demo project 25", { exact: true }).click();
  await expect(page.getByRole("tab", { name: "Overview" })).toBeVisible();
  const count = (table: string) => reads.filter(url =>
    url.pathname.endsWith("/" + table) && url.searchParams.has("project_id")).length;
  await expect.poll(() => count("payments")).toBe(1);
  expect(count("project_documents")).toBe(0);
  expect(count("manufacturing_tracker")).toBe(0);
  await page.getByRole("tab", { name: "Documents", exact: true }).click();
  await expect.poll(() => count("project_documents")).toBe(1);
  await page.getByRole("tab", { name: "Overview" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByText("Page 2 of 2")).toBeVisible();
  await page.getByText("Demo project 25", { exact: true }).click();
  await expect(page.getByRole("tab", { name: "Overview" })).toBeVisible();
  expect(count("payments")).toBe(1);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test("direct project code resolves without fetching the full list and unknown codes show a recovery link", async ({ page }) => {
  const { reads, errors } = await mockWorkspace(page);
  await page.goto("/projects/BB-2/payments");
  await expect(page.getByRole("heading", { name: "Demo project 2", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Payments" })).toHaveAttribute("aria-selected", "true");
  expect(reads.some(url => url.pathname.endsWith("/projects") && url.searchParams.get("select")?.includes("client_phone") && !url.searchParams.has("project_id"))).toBe(false);
  await page.goto("/projects/unknown-project");
  await expect(page.getByText("Project not found.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Back to projects" }).click();
  await expect(page.getByPlaceholder("Search projects...")).toBeVisible();
  expect(errors).toEqual([]);
});

test("lead bulk stage picker supports explicitly clearing a sub-stage", async ({ page }) => {
  const { errors, writes } = await mockWorkspace(page);
  await page.goto("/leads");
  await page.getByRole("checkbox", { name: "Select Demo lead", exact: true }).click();
  await page.getByRole("button", { name: "Bulk Stage" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").first().click();
  await page.getByRole("option", { name: /Ringing/ }).click();
  await dialog.getByRole("combobox").nth(1).click();
  await page.getByRole("option", { name: "1st Ring" }).click();
  await dialog.getByRole("combobox").nth(1).click();
  await page.getByRole("option", { name: "None", exact: true }).click();
  await expect(dialog.getByRole("combobox").nth(1)).toHaveText("None");
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

test("project list stays usable during a slow read and can retry a failed read", async ({ page }) => {
  await mockWorkspace(page);
  let release: () => void;
  const pause = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/rest/v1/projects?**", async route => {
    if (!new URL(route.request().url()).searchParams.get("select")?.includes("client_phone")) return route.fallback();
    await pause;
    await route.fulfill({ status: 403, json: { code: "42501", message: "Test read failure" } });
  });
  await page.goto("/projects");
  await expect(page.getByPlaceholder("Search projects...")).toBeVisible();
  await expect(page.getByRole("status", { name: "Loading projects" })).toBeVisible();
  await expect(page.getByText("No projects found")).toHaveCount(0);
  release!();
  await expect(page.getByRole("alert")).toContainText("Could not load projects.");
  await page.unroute("**/rest/v1/projects?**");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Demo project 1", { exact: true })).toBeVisible();
});

test("signing into another account starts with its own empty project list", async ({ page }) => {
  const { errors } = await mockWorkspace(page);
  await page.goto("/projects");
  await expect(page.getByText("Demo project 1", { exact: true })).toBeVisible();
  const previousSession = await page.evaluate(() => JSON.parse(localStorage.getItem("sb-127-auth-token")!));
  await page.route("**/auth/v1/logout**", route => route.fulfill({ status: 204 }));
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  const secondUser = { ...previousSession.user, id: "10000000-0000-4000-8000-000000000002", email: "second@example.test" };
  await page.route("**/auth/v1/token**", route => route.fulfill({ json: { ...previousSession, user: secondUser } }));
  await page.route("**/rest/v1/projects?**", route => route.fulfill({ json: [] }));
  await page.getByLabel("Email address").fill(secondUser.email);
  await page.getByLabel("Password", { exact: true }).fill("fixture-only");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("No projects found")).toBeVisible();
  await expect(page.getByText("Demo project 1", { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("CRM pages open with a signed-in admin and fresh leads are reused on return", async ({ page }) => {
  const { reads, errors } = await mockWorkspace(page);
  await page.goto("/leads");
  await expect(page.getByRole("checkbox", { name: "Select Demo lead" })).toBeVisible();
  const leadReads = () => reads.filter(url => url.pathname.endsWith("/leads") && url.searchParams.get("select") === "*").length;
  const initialReads = leadReads();
  await expect(page.getByRole("link", { name: "My tasks", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Projects", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Leads", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Select Demo lead" })).toBeVisible();
  expect(leadReads()).toBe(initialReads);
  for (const [path, heading] of [
    ["/profile", "My Profile"], ["/settings", "Settings"], ["/admin", "Admin Dashboard"],
    ["/admin/users", "Employees"], ["/admin/tasks", "Task & Lead Assignment"],
    ["/admin/roles", "Team Roles"], ["/admin/employees", "Employee Directory"],
    ["/admin/notifications", "Send Notifications"], ["/team-tasks", "Team Task Report"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading, exact: true }).first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("project work schedule shows admin end-date popup and stops work cleanly", async ({ page }) => {
  const { errors } = await mockWorkspace(page);
  await page.goto("/projects");
  await page.getByRole("button", { name: /Work Schedule/ }).click();
  await expect(page.getByRole("heading", { name: "Project Work Schedule" })).toBeVisible();
  await page.getByRole("button", { name: "Schedule Project" }).first().click();

  const scheduleModal = page.getByRole("dialog", { name: "Schedule Project Work" });
  await expect(scheduleModal).toBeVisible();
  await scheduleModal.locator("#schedule-start-date").fill("2026-01-01");
  await scheduleModal.locator("#schedule-end-date").fill("2026-01-10");
  await scheduleModal.getByRole("button", { name: "Save Schedule" }).click();

  const adminPopup = page.getByRole("dialog", { name: /Project Work End Date Reached/ });
  await expect(adminPopup).toBeVisible();
  await expect(adminPopup).toContainText("Demo project 1");
  await adminPopup.getByRole("button", { name: "Stop Work (No)" }).click();

  await expect(adminPopup).toBeHidden();
  await expect(page.getByText("No Work", { exact: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("dashboard summary refreshes live after lead stage mutation", async ({ page }) => {
  const { errors } = await mockWorkspace(page);
  let activeLeadsCount = 1;
  let noGoLeadsCount = 0;
  let summaryReads = 0;

  await page.route("http://127.0.0.1:54321/rest/v1/rpc/crm_dashboard_summary**", async route => {
    summaryReads += 1;
    await route.fulfill({
      json: {
        total_leads: 1,
        assigned_leads: 0,
        active_leads: activeLeadsCount,
        no_go_leads: noGoLeadsCount,
        done_leads: 0,
        total_tasks: 0,
        completed_tasks: 0,
        pipeline: 0,
        won_revenue: 0,
        open_deals: 0,
        by_employee: {},
      },
    });
  });

  await page.route("http://127.0.0.1:54321/rest/v1/leads**", async route => {
    const method = route.request().method();
    if (method === "PATCH") {
      activeLeadsCount = 0;
      noGoLeadsCount = 1;
      await route.fulfill({ json: [] });
      return;
    }
    await route.fallback();
  });

  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Admin Dashboard", exact: true })).toBeVisible();
  await expect(page.getByText("Lead Business Status")).toBeVisible();
  expect(summaryReads).toBe(1);

  await page.getByRole("link", { name: "Leads", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select Demo lead", exact: true }).click();
  await page.getByRole("button", { name: "Bulk Stage" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").first().click();
  await page.getByRole("option", { name: /Lost/ }).click();
  await dialog.getByRole("button", { name: /Update 1 Lead/ }).click();

  await page.goBack();
  await expect(page.getByRole("heading", { name: "Admin Dashboard", exact: true })).toBeVisible();
  await expect.poll(() => summaryReads).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

test("owner promotes employee role cleanly via fallback when update_employee RPC is missing", async ({ page }) => {
  const { errors } = await mockWorkspace(page);
  let targetRole = "employee";

  await page.route("http://127.0.0.1:54321/rest/v1/rpc/employee_assigned_lead_totals**", route =>
    route.fulfill({
      status: 404,
      json: { code: "PGRST202", message: "Could not find the function public.employee_assigned_lead_totals in the schema cache" },
    })
  );
  await page.route("http://127.0.0.1:54321/rest/v1/rpc/update_employee**", route =>
    route.fulfill({
      status: 404,
      json: { code: "PGRST202", message: "Could not find the function public.update_employee(_profile, _role, _user_id) in the schema cache" },
    })
  );
  await page.route("http://127.0.0.1:54321/rest/v1/rpc/set_user_primary_role**", async route => {
    const body = route.request().postDataJSON() as { _role?: string } | null;
    if (body?._role) targetRole = body._role;
    await route.fulfill({ status: 204 });
  });
  await page.route("http://127.0.0.1:54321/rest/v1/profiles**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "PATCH") {
      await route.fulfill({ json: [] });
      return;
    }
    if (url.searchParams.get("user_id")?.includes(userId)) {
      await route.fulfill({ json: { display_name: "Owner", avatar_url: null } });
      return;
    }
    const range = req.headers()["range"];
    const rows = !range || range.startsWith("0-")
      ? [
          {
            id: "p-1",
            user_id: "30000000-0000-4000-8000-000000000001",
            display_name: "Sushil Kumar",
            email: "sushil@banegabrand.com",
            phone: null,
            department: null,
            job_title: null,
            employee_status: "active",
            admin_notes: null,
            avatar_url: null,
            created_at: now,
          },
        ]
      : [];
    await route.fulfill({
      json: rows,
      headers: { "Content-Range": rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0" },
    });
  });
  await page.route("http://127.0.0.1:54321/rest/v1/user_roles**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.searchParams.get("user_id")?.includes(userId)) {
      await route.fulfill({ json: [{ role: "owner", user_id: userId }] });
      return;
    }
    const range = req.headers()["range"];
    const rows = !range || range.startsWith("0-")
      ? [
          { role: "owner", user_id: userId },
          { role: targetRole, user_id: "30000000-0000-4000-8000-000000000001" },
        ]
      : [];
    await route.fulfill({
      json: rows,
      headers: { "Content-Range": rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0" },
    });
  });

  await page.goto("/admin/users");
  await expect(page.getByText("Sushil Kumar")).toBeVisible();
  await page.getByRole("button", { name: "Edit Sushil Kumar" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "Admin", exact: true }).click();
  await dialog.getByRole("button", { name: "Save Changes" }).click();

  await expect(dialog).toBeHidden();
  expect(targetRole).toBe("admin");
  await expect(page.getByRole("row", { name: /Sushil Kumar/ })).toContainText("Admin");
  expect(errors).toEqual([]);
});

test("admin cannot edit other admins or owners and cannot promote employees to admin", async ({ page }) => {
  const { errors } = await mockWorkspace(page);

  await page.route("http://127.0.0.1:54321/rest/v1/profiles**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.searchParams.get("user_id")?.includes(userId)) {
      await route.fulfill({ json: { display_name: "Mayank", avatar_url: null } });
      return;
    }
    const range = req.headers()["range"];
    const rows = !range || range.startsWith("0-")
      ? [
          {
            id: "p-owner",
            user_id: "30000000-0000-4000-8000-000000000010",
            display_name: "Owner Boss",
            email: "owner@banegabrand.com",
            phone: null, department: null, job_title: null, employee_status: "active", admin_notes: null, avatar_url: null, created_at: now,
          },
          {
            id: "p-admin",
            user_id: "30000000-0000-4000-8000-000000000011",
            display_name: "Other Admin",
            email: "other@banegabrand.com",
            phone: null, department: null, job_title: null, employee_status: "active", admin_notes: null, avatar_url: null, created_at: now,
          },
          {
            id: "p-emp",
            user_id: "30000000-0000-4000-8000-000000000012",
            display_name: "Amit Emp",
            email: "amit@banegabrand.com",
            phone: null, department: null, job_title: null, employee_status: "active", admin_notes: null, avatar_url: null, created_at: now,
          },
        ]
      : [];
    await route.fulfill({
      json: rows,
      headers: { "Content-Range": rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0" },
    });
  });

  await page.route("http://127.0.0.1:54321/rest/v1/user_roles**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.searchParams.get("user_id")?.includes(userId)) {
      await route.fulfill({ json: [{ role: "admin", user_id: userId }] });
      return;
    }
    const range = req.headers()["range"];
    const rows = !range || range.startsWith("0-")
      ? [
          { role: "admin", user_id: userId },
          { role: "owner", user_id: "30000000-0000-4000-8000-000000000010" },
          { role: "admin", user_id: "30000000-0000-4000-8000-000000000011" },
          { role: "employee", user_id: "30000000-0000-4000-8000-000000000012" },
        ]
      : [];
    await route.fulfill({
      json: rows,
      headers: { "Content-Range": rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0" },
    });
  });

  await page.goto("/admin/users");
  await expect(page.getByText("Owner Boss")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit Owner Boss" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Edit Other Admin" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Edit Amit Emp" })).toBeEnabled();

  await page.getByRole("button", { name: "Edit Amit Emp" }).click();
  const editDialog = page.getByRole("dialog");
  await editDialog.getByRole("combobox").first().click();
  await expect(page.getByRole("option", { name: "Admin", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await editDialog.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Add Employee" }).click();
  const addDialog = page.getByRole("dialog");
  await expect(addDialog.getByText("Only the Owner can create Admin accounts.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("created-date filter updates lead tabs, rows and totals together", async ({ page }) => {
  const recent = { created_at: "2026-11-30T12:00:00", stage: "converted", status: "converted", sub_stage: "meeting_booked" };
  await mockWorkspace(page, [
    { ...recent, id: "one", name: "Recent meeting" },
    { ...recent, id: "two", name: "Prior meeting", created_at: now },
    { ...recent, id: "three", name: "Deleted meeting", business_status: "deleted" },
    { id: "four", name: "Prior lost", stage: "lost", status: "lost", created_at: now },
  ]);
  await page.goto("/leads");
  const tabs = page.getByRole("navigation", { name: "Lead views" });
  const converted = tabs.getByRole("button", { name: /Converted/ });
  await expect(converted).toContainText("2");
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByLabel("Created from", { exact: true }).fill("2026-11-30");
  await expect(converted).toContainText("1");
  await expect(tabs.getByRole("button", { name: /Meetings Booked/ })).toContainText("1");
  await expect(tabs.getByRole("button", { name: /Lost Leads/ })).toContainText("0");
  await expect(tabs.getByRole("button", { name: /Deleted Leads/ })).toContainText("1");
  await converted.click();
  await expect(page.getByRole("row").filter({ hasText: "Recent meeting" })).toHaveCount(1);
  await expect(page.getByRole("row").filter({ hasText: "Prior meeting" })).toHaveCount(0);
  await page.getByLabel("Created from", { exact: true }).fill("2026-12-01");
  await expect(converted).toContainText("0");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(converted).toContainText("2");
  await expect(page.getByRole("row").filter({ hasText: "Prior meeting" })).toHaveCount(1);
});
