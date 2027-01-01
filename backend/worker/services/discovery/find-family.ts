import type { Family } from "../../../db/schema";

const RESOURCES: ReadonlySet<string> = new Set(
  "users accounts cases messages orders products reports tickets teams tasks projects customers payments invoices items events files contacts comments jobs profiles subscriptions sessions organizations".split(
    " ",
  ),
);

/** The group a path suggests by itself: its first word, when that is a well-known kind of resource. */
export function findFamily(path: string): Family | undefined {
  const [, prefix, word] = /^(\/(?:api\/)?(?:v\d+\/)?([a-z]+))(?:\/|$)/.exec(path) ?? [];
  if (!prefix || !word || !RESOURCES.has(word)) return undefined;
  const name = word === "messages" ? "Messaging" : word.charAt(0).toUpperCase() + word.slice(1);
  return { id: prefix, prefix, name };
}
