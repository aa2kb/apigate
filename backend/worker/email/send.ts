import { errorMessage } from "../lib/error-message";
import { PRODUCT_NAME } from "./templates";

/** A composed email: who it goes to, and its subject and bodies. */
export type OutgoingEmail = { to: string; subject: string; text: string; html: string };

export type EmailEnv = { EMAIL: SendEmail; EMAIL_FROM: string; EMAIL_DELIVERY?: string };

/**
 * Sends through Cloudflare Email Service. With EMAIL_DELIVERY=log (local dev) the email is
 * also printed, because the local binding only simulates delivery.
 */
export async function sendEmail(env: EmailEnv, email: OutgoingEmail): Promise<void> {
  if (env.EMAIL_DELIVERY === "log") {
    console.log(`[email] to ${email.to}: ${email.subject}\n${email.text}`);
  }
  await env.EMAIL.send({
    from: { email: env.EMAIL_FROM, name: PRODUCT_NAME },
    to: email.to,
    subject: email.subject,
    text: email.text,
    html: email.html,
  });
}

/** Sends in the background (after the response) and logs failures instead of throwing. */
export function sendEmailLater(
  env: EmailEnv,
  waitUntil: (p: Promise<unknown>) => void,
  email: OutgoingEmail,
): void {
  const sendOrLog = async (): Promise<void> => {
    try {
      await sendEmail(env, email);
    } catch (error) {
      console.error("Email failed", email.subject, errorMessage(error));
    }
  };
  waitUntil(sendOrLog());
}
