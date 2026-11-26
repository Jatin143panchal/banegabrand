import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return reply(401, { error: "Sign in again." });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return reply(401, { error: "Sign in again." });
    const { data: roles, error } = await admin.from("user_roles").select("role")
      .eq("user_id", user.id).in("role", ["owner", "admin"]);
    if (error) return reply(503, { error: "Could not verify permissions." });
    if (!roles?.length) return reply(403, { error: "Admin access required." });

    const callerIsOwner = roles.some((r) => r.role === "owner");
    const body = await req.json().catch(() => null);
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const department = typeof body?.department === "string" ? body.department.trim().slice(0, 100) : "";
    if (!name || name.length > 120 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        typeof body?.password !== "string" || body.password.length < 8 || body.password.length > 72 ||
        !["admin", "employee"].includes(body.role)) {
      return reply(400, { error: "Enter a name, email, valid role and an 8-72 character password." });
    }
    if (body.role === "admin" && !callerIsOwner) {
      return reply(403, { error: "Only the Owner can create Admin accounts." });
    }
    const { data, error: createError } = await admin.auth.admin.createUser({
      email, password: body.password, email_confirm: true,
      user_metadata: { full_name: name }, app_metadata: { employee_role: body.role },
    });
    if (createError) return reply(createError.status || 400, { error: createError.message });
    if (department) {
      await admin.from("profiles").update({ department }).eq("user_id", data.user.id);
    }
    return reply(201, { id: data.user.id });
  } catch {
    return reply(500, { error: "Employee creation could not be confirmed. Refresh the list before retrying." });
  }
});
