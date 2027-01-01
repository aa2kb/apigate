import { loader } from "fumadocs-core/source";
import { defineDocs } from "fumadocs-mdx/macro";

const docs = defineDocs({ dir: "generated/docs" });

// The site is mounted at /docs by Next's basePath, so page URLs here start at "/" (Next adds the prefix to links).
export const source = loader({ baseUrl: "/", source: docs.toFumadocsSource() });
