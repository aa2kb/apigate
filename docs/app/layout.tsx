import "@fontsource-variable/geist";
import "./globals.css";
import { RootProvider } from "fumadocs-ui/provider/next";
import type { Metadata } from "next";
import type { ReactNode, ReactElement } from "react";

import SearchDialog from "@/components/search";
import { PRODUCT_NAME } from "@/lib/site";

export const metadata: Metadata = {
  icons: { icon: "/docs/gate.svg" },
  title: { default: `${PRODUCT_NAME} docs`, template: `%s · ${PRODUCT_NAME} docs` },
  description: "Guides, the apigate command line and the API reference.",
};

/**
 * The Scalar reference used to live at /docs, and its deep links are fragments (#tag/keys, #operation/...), which a
 * server redirect cannot carry. Send them to the same place on the new page.
 */
const OLD_DEEP_LINKS = `(function(){var l=location;if(/^\\/docs\\/?$/.test(l.pathname)&&/^#(tag|operation|model|description|webhook)(\\/|$)/.test(l.hash)){l.replace("/docs/api-reference/"+l.hash);}})();`;

/** Render the documentation layout. */
export default function Layout({ children }: { children: ReactNode }): ReactElement {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="flex min-h-screen flex-col">
        <script>{OLD_DEEP_LINKS}</script>
        <RootProvider search={{ SearchDialog }}>{children}</RootProvider>
      </body>
    </html>
  );
}
