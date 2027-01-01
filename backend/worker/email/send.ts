import { writeLog } from "../write-log";
import { PRODUCT_NAME } from "./templates";

/** A composed email: who it goes to, and its subject and bodies. */
export type OutgoingEmail = { to: string; subject: string; text: string; html: string };

export type EmailEnv = { EMAIL: SendEmail; EMAIL_FROM: string; EMAIL_DELIVERY?: string };

/**
 * Sends through Cloudflare Email Service. Local simulations log only the delivery attempt.
 */
async function sendEmail(env: EmailEnv, email: OutgoingEmail): Promise<void> {
  if (env.EMAIL_DELIVERY === "log") {
    writeLog({ level: "log", result: { level: "info", operation: "email.delivery.simulated" } });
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
      writeLog({ level: "error", operation: "email.delivery.failed", error });
    }
  };
  waitUntil(sendOrLog());
}
