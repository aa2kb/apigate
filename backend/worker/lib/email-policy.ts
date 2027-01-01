export type EmailPolicy = { domains: string[]; emails: string[] };

/** Splits a comma-separated setting into trimmed, lower-case entries. */
export function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

/** Builds the email policy from Worker settings. */
export function toEmailPolicy(env: {
  ALLOWED_EMAIL_DOMAINS?: string;
  ALLOWED_EMAILS?: string;
}): EmailPolicy {
  return { domains: parseList(env.ALLOWED_EMAIL_DOMAINS), emails: parseList(env.ALLOWED_EMAILS) };
}

/** True when the policy is empty (no restriction) or the email matches a domain or listed email. */
export function isEmailAllowed(email: unknown, policy: EmailPolicy): boolean {
  if (policy.domains.length === 0 && policy.emails.length === 0) return true;
  if (typeof email !== "string" || !email.includes("@")) return false;
  const normalized = email.trim().toLowerCase();
  const domain = normalized.slice(normalized.lastIndexOf("@") + 1);
  return policy.emails.includes(normalized) || policy.domains.includes(domain);
}
