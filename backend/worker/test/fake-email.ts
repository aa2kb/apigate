import { vi } from "vitest";

import type * as delivery from "../email/send";
import type { OutgoingEmail } from "../email/send";

/** The test file and its mock share one mailbox until the next module reset. */
const sentEmails = vi.hoisted((): OutgoingEmail[] => []);
export { sentEmails };

/** Stand-in for worker/email/send: vi.mock("../email/send", async () => (await import("./fake-email")).fakeEmailModule()) */
export function fakeEmailModule(): typeof delivery & {
  sendEmail: (env: unknown, email: OutgoingEmail) => Promise<void>;
} {
  const sendEmail = async (_env: unknown, email: OutgoingEmail): Promise<void> => {
    sentEmails.push(email);
  };
  return {
    sendEmail,
    sendEmailLater: (_env: unknown, _waitUntil: unknown, email: OutgoingEmail) =>
      void sendEmail(_env, email),
  };
}
