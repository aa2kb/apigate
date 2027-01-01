import type { BaseLayoutProps, LayoutTab } from "fumadocs-ui/layouts/shared";

import { BrandBox, BrandWordmark } from "@/components/brand";
import { MobileSections } from "@/components/mobile-sections";
import { API_REFERENCE_PATH, APP_URL, PRODUCT_NAME } from "@/lib/site";
import { source } from "@/lib/source";

export { API_REFERENCE_PATH };

/** The same header on every page: logo, the three sections as tabs, search, theme and a link to the console. */
export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="inline-flex items-center gap-2 font-medium">
          <span className="sr-only">{PRODUCT_NAME}</span>
          <BrandBox />
          <BrandWordmark width={70} />
          <span className="font-normal text-fd-muted-foreground">Docs</span>
        </span>
      ),
      url: "/",
    },
    links: [
      // The section tabs are not shown on a phone, so the mobile menu lists the three sections and marks the current one.
      { type: "custom", on: "menu", children: <MobileSections /> },
      { type: "main", text: "Console", url: APP_URL, external: true },
    ],
  };
}

/** Guides, CLI Reference and API Reference: the three sections; the active one is highlighted. */
export type Section = "guides" | "cli" | "api";

/** `current` marks the active tab with aria-current in the HTML itself, like the mobile menu does. */
export function sectionTabs(current: Section): LayoutTab[] {
  const mark = (s: Section) => (s === current ? { "aria-current": "page" as const } : undefined);
  const urls = source.getPages().map((p) => p.url);
  const inCli = (u: string) => u === "/cli" || u.startsWith("/cli/");
  return [
    {
      title: "Guides",
      description: "Get started and learn the product",
      url: "/",
      urls: new Set(urls.filter((u) => !inCli(u))),
      props: mark("guides"),
    },
    {
      title: "CLI Reference",
      description: "Install the apigate command line and every command",
      url: "/cli",
      urls: new Set(urls.filter(inCli)),
      props: mark("cli"),
    },
    {
      title: "API Reference",
      description: "Every endpoint, with examples",
      url: API_REFERENCE_PATH,
      urls: new Set([API_REFERENCE_PATH]),
      props: mark("api"),
    },
  ];
}
