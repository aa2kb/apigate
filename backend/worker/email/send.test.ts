import { afterEach, expect, it, vi } from "vitest";

import { sendEmailLater } from "./send";

afterEach(() => {
  vi.restoreAllMocks();
});

it("keeps message details out of simulated delivery and failure logs", async () => {
  const log = vi.spyOn(console, "log").mockReturnValue();
  const failed = vi.spyOn(console, "error").mockReturnValue();
  const send = vi.fn().mockRejectedValue(new TypeError("private body"));
  const pending: Promise<unknown>[] = [];
  const mail = {
    to: "recipient@example.com",
    subject: "private subject",
    text: "private body",
    html: "private html",
  };
  sendEmailLater(
    { EMAIL: { send }, EMAIL_DELIVERY: "log", EMAIL_FROM: "from@example.com" },
    (job) => {
      pending.push(job);
    },
    mail,
  );
  await Promise.all(pending);
  expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(mail));
  expect(log).toHaveBeenCalledExactlyOnceWith(
    '{"level":"info","operation":"email.delivery.simulated"}',
  );
  expect(failed).toHaveBeenCalledExactlyOnceWith(
    '{"level":"error","operation":"email.delivery.failed","code":"TypeError"}',
  );
});
