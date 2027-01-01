import type { EmailPolicy } from "./email-policy";
import { parseList } from "./parse-list";

/** Builds the email policy from Worker settings. */
export function toEmailPolicy(env: {
  ALLOWED_EMAIL_DOMAINS?: string;
  ALLOWED_EMAILS?: string;
}): EmailPolicy {
  return { domains: parseList(env.ALLOWED_EMAIL_DOMAINS), emails: parseList(env.ALLOWED_EMAILS) };
}
