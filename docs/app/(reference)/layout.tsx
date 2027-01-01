import type { ReactNode } from "react";

import { SiteLayout } from "@/components/site-layout";

/** The API reference has its own navigation (Scalar's), so the docs sidebar is off; the header is the same. */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <SiteLayout sidebar={false} current="api">
      {children}
    </SiteLayout>
  );
}
