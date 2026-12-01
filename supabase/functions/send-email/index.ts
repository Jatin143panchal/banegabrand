import { handleMail } from "../_shared/mail.ts";

Deno.serve(req => handleMail(req, false));
