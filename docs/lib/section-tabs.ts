import type { LayoutTab } from "fumadocs-ui/layouts/shared";

import { API_REFERENCE_PATH } from "@/lib/site";
import { source } from "@/lib/source";

const inCli = (url: string): boolean => url === "/cli" || url.startsWith("/cli/");

/** Guides, CLI Reference and API Reference: the three sections; the active one is highlighted. */
export type Section = "guides" | "cli" | "api";

/** `current` marks the active tab with aria-current in the HTML itself, like the mobile menu does. */
export function sectionTabs(current: Section): LayoutTab[] {
  const mark = (section: Section): { props: { "aria-current": "page" } } | { props?: never } =>
    section === current ? { props: { "aria-current": "page" as const } } : {};
  const urls = source.getPages().map((page) => page.url);
  return [
    {
      title: "Guides",
      description: "Get started and learn the product",
      url: "/",
      urls: new Set(urls.filter((url) => !inCli(url))),
      ...mark("guides"),
    },
    {
      title: "CLI Reference",
      description: "Install the apigate command line and every command",
      url: "/cli",
      urls: new Set(urls.filter((url) => inCli(url))),
      ...mark("cli"),
    },
    {
      title: "API Reference",
      description: "Every endpoint, with examples",
      url: API_REFERENCE_PATH,
      urls: new Set([API_REFERENCE_PATH]),
      ...mark("api"),
    },
  ];
}
