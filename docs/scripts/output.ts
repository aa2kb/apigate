import { existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
export const SITE = path.join(ROOT, "docs");
/** Generated assets go to the Worker's public folder: backend/public here, public/ at the top of the hosted build (there `void.config.ts` sits at the root). */
export const PUBLIC_DIR =
  process.env.APIGATE_PUBLIC_DIR ??
  path.join(ROOT, existsSync(path.join(ROOT, "void.config.ts")) ? "public" : "backend/public");
export const DOCS_OUT = path.join(PUBLIC_DIR, "docs");
