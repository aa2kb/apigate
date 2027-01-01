import "@fontsource-variable/geist";
import "./globals.css";
import type { Metadata } from "next";

import { PRODUCT_NAME } from "@/lib/site";

export { DocsRoot as default } from "@/components/docs-root";

export const metadata: Metadata = {
  icons: { icon: "/docs/gate.svg" },
  title: { default: `${PRODUCT_NAME} docs`, template: `%s · ${PRODUCT_NAME} docs` },
  description: "Guides, the apigate command line and the API reference.",
};
