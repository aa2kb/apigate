import { createFromSource } from "fumadocs-core/search/server";

import { source } from "@/lib/source";

// Built once at export time; the browser downloads it on first search.
export const revalidate = false;
export const { staticGET: GET } = createFromSource(source);
