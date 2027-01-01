import type { ReactNode } from "react";

import { SiteLayout } from "@/components/site-layout";

export default function Layout({ children }: { children: ReactNode }) {
  return <SiteLayout current="guides">{children}</SiteLayout>;
}
