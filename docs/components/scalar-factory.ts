type Factory = (element: HTMLElement, config: Record<string, unknown>) => unknown;

function hasFactory(bundle: unknown): bundle is { createApiReference: Factory } {
  return (
    typeof bundle === "object" &&
    bundle !== null &&
    "createApiReference" in bundle &&
    typeof bundle.createApiReference === "function"
  );
}

/** Read the callable export from the dynamically loaded standalone Scalar module. */
export function scalarFactory(bundle: unknown): Factory {
  if (!hasFactory(bundle)) throw new TypeError("createApiReference is not a function");
  return bundle.createApiReference;
}
