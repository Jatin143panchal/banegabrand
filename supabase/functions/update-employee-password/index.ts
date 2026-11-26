import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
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

    const { data: roles, error: roleError } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .in("role", ["owner", "admin"]);
    if (roleError) return reply(503, { error: "Could not verify permissions." });
    if (!roles?.length) return reply(403, { error: "Admin access required." });

    const callerIsOwner = roles.some((r) => r.role === "owner");

    const body = await req.json().catch(() => null);
    const userId = typeof body?.user_id === "string" ? body.user_id.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!UUID_RE.test(userId) || password.length < 8 || password.length > 72) {
      return reply(400, { error: "Provide a valid employee user_id and an 8-72 character password." });
    }

    if (!callerIsOwner) {
      const { data: targetRoles, error: targetRoleError } = await admin
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .in("role", ["owner", "admin"])
        .limit(1);
      if (targetRoleError) return reply(503, { error: "Could not verify target account permissions." });
      if (targetRoles?.length) {
        return reply(403, { error: "Only the Owner can update passwords for Admin or Owner accounts." });
      }
    }

    const { error: updateError } = await admin.auth.admin.updateUserById(userId, { password });
    if (updateError) return reply(updateError.status || 400, { error: updateError.message });

    return reply(200, { ok: true, id: userId });
  } catch {
    return reply(500, { error: "Could not update employee password." });
  }
});
