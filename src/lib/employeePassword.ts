import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export function validateOptionalPassword(password: string): string | null {
  if (!password) return null;
  if (password.length < 8 || password.length > 72) {
    return "Password must be 8 to 72 characters.";
  }
  return null;
}

export async function updateEmployeePassword(userId: string, password: string): Promise<void> {
  const validationError = validateOptionalPassword(password);
  if (validationError) throw new Error(validationError);

  const { error } = await supabase.functions.invoke("update-employee-password", {
    body: { user_id: userId, password },
  });
  if (!error) return;

  const details = error instanceof FunctionsHttpError
    ? await error.context.json().catch(() => null)
    : null;
  if (error instanceof FunctionsHttpError && error.context.status === 404) {
    throw new Error("Password update is unavailable. Deploy update-employee-password to the connected Supabase project.");
  }
  if (error.name === "FunctionsFetchError") {
    throw new Error("Could not reach password update service. Check your connection and deploy update-employee-password.");
  }
  throw new Error(details?.error || error.message);
}
