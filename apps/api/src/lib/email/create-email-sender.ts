import type { Bindings } from "../../types/env";
import type { EmailSender } from "./email-sender";
import { ResendEmailSender } from "./resend-email-sender";

export function createEmailSender(env: Bindings): EmailSender {
  if (env.EMAIL_PROVIDER !== "resend" || !env.RESEND_API_KEY || !env.EMAIL_FROM)
    throw new Error("Email provider is not configured");
  return new ResendEmailSender(env.RESEND_API_KEY, env.EMAIL_FROM);
}
