import type { Bindings } from "./types";

// Wrangler checks at deploy time that every binding is there, so at run time only the object itself is checked.
function hasBindings(env: unknown): env is Bindings {
  return typeof env === "object" && env !== null;
}

/** The Worker's bindings, from the untyped value that the platform passes to each entry point. */
export function bindingsFrom(env: unknown): Bindings {
  if (!hasBindings(env)) throw new Error("Missing Worker bindings");
  return env;
}
