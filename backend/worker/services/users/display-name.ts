import type { User } from "../../../db/schema";

/** "First Last", falling back to the email's local part. */
export function displayName(user: Pick<User, "firstName" | "lastName" | "email">): string {
  return `${user.firstName} ${user.lastName}`.trim() || user.email.replace(/@.*$/s, "");
}
