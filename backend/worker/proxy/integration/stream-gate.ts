import { requirePresent } from "../../lib/require-present";

/** Let a stream test release a pending read when its assertions finish. */
export function streamGate(): { gate: Promise<void>; finish: () => void } {
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { gate, finish: requirePresent(release, "stream resolver") };
}
