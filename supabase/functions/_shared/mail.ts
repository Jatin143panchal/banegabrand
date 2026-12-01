import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import nodemailer from "npm:nodemailer@10.0.10";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
const mailbox = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

export async function handleMail(req: Request, onboarding: boolean): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  const authorization = req.headers.get("Authorization") || "";
  if (!/^Bearer \S+$/i.test(authorization)) return reply(401, { error: "Sign in again." });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error } = await client.auth.getUser(authorization.slice(7));
    if (error || !user) return reply(401, { error: "Sign in again." });
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return reply(400, { error: "Invalid message." });
    let { to, subject, html, text } = body;
    const taskNotice = !onboarding && body.kind === "task-completed";
    if (taskNotice) {
      if (typeof body.taskId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.taskId))
        return reply(400, { error: "Provide a task ID." });
    } else if (onboarding) {
      if (typeof body.employeeId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.employeeId))
        return reply(400, { error: "Provide an employee ID." });
    } else if (typeof to !== "string" || to.length > 254 || !mailbox.test(to) ||
      typeof subject !== "string" || !subject.trim() || subject.length > 300 || /[\r\n]/.test(subject) ||
      (html !== undefined && (typeof html !== "string" || html.length > 200000)) ||
      (text !== undefined && (typeof text !== "string" || text.length > 200000)) || (!html && !text)) {
      return reply(400, { error: "Invalid recipient or message." });
    }
    const quota = await client.rpc("reserve_crm_email", { task_notice: taskNotice });
    if (quota.error) return reply(503, { error: "Could not verify mail permissions." });
    if (quota.data === "limited") return reply(429, { error: "Hourly sending limit reached." });
    if (quota.data !== "allowed") return reply(403, { error: "Admin access required." });
    if (onboarding) {
      const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      const account = await admin.auth.admin.getUserById(body.employeeId);
      if (account.error || !account.data.user?.email) return reply(404, { error: "Employee unavailable." });
      to = account.data.user.email;
      subject = "Welcome to Banega Brand";
      text = "Your CRM account is ready. Sign in with your work email.";
      html = undefined;
    }
    if (taskNotice) {
      const task = await client.from("project_tasks")
        .select("project_id, task_name, assigned_to, assigned_to_email, department, employee_remarks")
        .eq("id", body.taskId).eq("status", "completed").maybeSingle();
      if (task.error || !task.data) return reply(404, { error: "Completed task unavailable." });
      const assigned = task.data.assigned_to === user.id ||
        (!!user.email && task.data.assigned_to_email?.toLowerCase() === user.email.toLowerCase());
      if (!assigned) {
        const privileged = await client.from("user_roles").select("role").eq("user_id", user.id)
          .in("role", ["owner", "admin"]).limit(1);
        if (!privileged.data?.length) return reply(403, { error: "Task permission required." });
      }
      const project = await client.from("projects").select("name, client_email")
        .eq("id", task.data.project_id).maybeSingle();
      to = project.data?.client_email?.trim();
      if (!to || !mailbox.test(to)) return reply(400, { error: "Project recipient unavailable." });
      subject = "Project task completed";
      text = [project.data?.name, task.data.task_name, task.data.department, task.data.employee_remarks]
        .filter(Boolean).join("\n");
      html = undefined;
    }
    const from = Deno.env.get("FROM_EMAIL") || Deno.env.get("SMTP_FROM_EMAIL") || "info@banegabrand.com";
    const message = { from, to, subject, html, text };
    const key = Deno.env.get("RESEND_API_KEY");
    if (key) {
      const result = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(message),
      });
      if (!result.ok) return reply(502, { error: "Mail provider rejected the message." });
    } else {
      const user = Deno.env.get("SMTP_USER"), pass = Deno.env.get("SMTP_PASS");
      if (!user || !pass) return reply(503, { error: "Mail provider is not configured." });
      const port = Number(Deno.env.get("SMTP_PORT") || 465);
      const transport = nodemailer.createTransport({
        host: Deno.env.get("SMTP_HOST") || "smtp.gmail.com", port, secure: port === 465,
        requireTLS: true, auth: { user, pass }, disableFileAccess: true, disableUrlAccess: true,
      });
      await transport.sendMail(message);
    }
    return reply(200, { success: true });
  } catch {
    return reply(502, { error: "Email delivery could not be confirmed." });
  }
}
