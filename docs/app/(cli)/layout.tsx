import type { ReactNode, ReactElement } from "react";

import { SiteLayout } from "@/components/site-layout";

/** Render the CLI reference layout. */
export default function Layout({ children }: { children: ReactNode }): ReactElement {
  return <SiteLayout current="cli">{children}</SiteLayout>;
}
