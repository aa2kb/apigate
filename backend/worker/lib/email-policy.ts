export type EmailPolicy = { domains: string[]; emails: string[] };

/** True when the policy is empty (no restriction) or the email matches a domain or listed email. */
export function isEmailAllowed(email: unknown, policy: EmailPolicy): boolean {
  if (policy.domains.length === 0 && policy.emails.length === 0) return true;
  if (typeof email !== "string" || !email.includes("@")) return false;
  const normalized = email.trim().toLowerCase();
  const domain = normalized.slice(normalized.lastIndexOf("@") + 1);
  return policy.emails.includes(normalized) || policy.domains.includes(domain);
}
