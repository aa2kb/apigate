import type { OutgoingEmail } from "../email/send";

/** Emails "sent" during tests, shared on globalThis (tests re-import the app after mocking). */
const g = globalThis as unknown as { __sentEmails?: OutgoingEmail[] };
export const sentEmails: OutgoingEmail[] = (g.__sentEmails ??= []);

/** Stand-in for worker/email/send: vi.mock("../email/send", async () => (await import("./fake-email")).fakeEmailModule()) */
export function fakeEmailModule() {
  const sendEmail = async (_env: unknown, email: OutgoingEmail): Promise<void> => {
    sentEmails.push(email);
  };
  return {
    sendEmail,
    sendEmailLater: (_env: unknown, _waitUntil: unknown, email: OutgoingEmail) =>
      void sendEmail(_env, email),
  };
}
