"use client";

import { usePathname } from "fumadocs-core/framework";
import { Link } from "fumadocs-core/link";
import type { ReactElement } from "react";

import { API_REFERENCE_PATH } from "@/lib/site";

const inCli = (pathname: string): boolean => pathname === "/cli" || pathname.startsWith("/cli/");
const inApi = (pathname: string): boolean =>
  pathname === API_REFERENCE_PATH || pathname.startsWith(`${API_REFERENCE_PATH}/`);

const SECTIONS = [
  {
    title: "Guides",
    url: "/",
    match: (pathname: string): boolean => !inCli(pathname) && !inApi(pathname),
  },
  { title: "CLI Reference", url: "/cli", match: inCli },
  { title: "API Reference", url: API_REFERENCE_PATH, match: inApi },
];

/** The three sections in the mobile menu, with the current one marked like the tabs of the desktop header. */
export function MobileSections(): ReactElement {
  const pathname = (usePathname() || "/").replace(/\/$/, "") || "/";
  return (
    <nav aria-label="Sections" className="flex flex-col gap-0.5 lg:hidden">
      {SECTIONS.map((section) => {
        const active = section.match(pathname);
        return (
          <Link
            key={section.url}
            href={section.url}
            data-active={active}
            aria-current={active ? "page" : undefined}
            className="rounded-lg p-2 text-start text-sm text-fd-muted-foreground transition-colors hover:bg-fd-accent/50 hover:text-fd-accent-foreground data-[active=true]:bg-fd-primary/10 data-[active=true]:font-medium data-[active=true]:text-fd-primary"
          >
            {section.title}
          </Link>
        );
      })}
    </nav>
  );
}
