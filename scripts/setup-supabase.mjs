import { createClient } from "@supabase/supabase-js";

const { VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CRM_OWNER_EMAIL, CRM_OWNER_PASSWORD } = process.env;
if (!VITE_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !CRM_OWNER_EMAIL || !CRM_OWNER_PASSWORD || CRM_OWNER_PASSWORD.length < 16) {
  console.error("Set the project URL, service role key, owner email and a unique owner password of at least 16 characters.");
  process.exit(1);
}
const client = createClient(VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { error } = await client.auth.admin.createUser({
  email: CRM_OWNER_EMAIL, password: CRM_OWNER_PASSWORD, email_confirm: true,
  app_metadata: { employee_role: "owner" },
});
if (error) {
  console.error("Could not create the owner. Check the migrations, project settings and whether the account already exists.");
  process.exit(1);
}
console.log("Owner account created.");
