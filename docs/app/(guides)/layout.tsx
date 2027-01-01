import type { ReactNode, ReactElement } from "react";

import { SiteLayout } from "@/components/site-layout";

/** Render the guides layout. */
export default function Layout({ children }: { children: ReactNode }): ReactElement {
  return <SiteLayout current="guides">{children}</SiteLayout>;
}
