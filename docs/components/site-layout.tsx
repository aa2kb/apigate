import { DocsLayout } from "fumadocs-ui/layouts/notebook";
import type { ReactNode, ReactElement } from "react";

import { baseOptions, sectionTabs } from "@/lib/layout.shared";
import type { Section } from "@/lib/layout.shared";
import { source } from "@/lib/source";

/** The one layout every page uses, so the header (logo, section tabs, search, theme) is identical everywhere. */
export function SiteLayout({
  children,
  sidebar = true,
  current,
}: {
  children: ReactNode;
  sidebar?: boolean;
  current: Section;
}): ReactElement {
  const base = baseOptions();
  return (
    <DocsLayout
      {...base}
      nav={{ ...base.nav, mode: "top" }}
      tree={sidebar ? source.getPageTree() : { name: "API Reference", children: [] }}
      tabs={sectionTabs(current)}
      tabMode="navbar"
      {...(!sidebar && { containerProps: { className: "no-docs-sidebar" } })}
    >
      {children}
    </DocsLayout>
  );
}
