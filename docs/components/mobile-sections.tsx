"use client";

import { usePathname } from "fumadocs-core/framework";
import Link from "fumadocs-core/link";

import { API_REFERENCE_PATH } from "@/lib/site";

const inCli = (p: string) => p === "/cli" || p.startsWith("/cli/");
const inApi = (p: string) => p === API_REFERENCE_PATH || p.startsWith(`${API_REFERENCE_PATH}/`);

const SECTIONS = [
  { title: "Guides", url: "/", match: (p: string) => !inCli(p) && !inApi(p) },
  { title: "CLI Reference", url: "/cli", match: inCli },
  { title: "API Reference", url: API_REFERENCE_PATH, match: inApi },
];

/** The three sections in the mobile menu, with the current one marked like the tabs of the desktop header. */
export function MobileSections() {
  const pathname = (usePathname() || "/").replace(/\/$/, "") || "/";
  return (
    <nav aria-label="Sections" className="flex flex-col gap-0.5 lg:hidden">
      {SECTIONS.map((s) => {
        const active = s.match(pathname);
        return (
          <Link
            key={s.url}
            href={s.url}
            data-active={active}
            aria-current={active ? "page" : undefined}
            className="rounded-lg p-2 text-start text-sm text-fd-muted-foreground transition-colors hover:bg-fd-accent/50 hover:text-fd-accent-foreground data-[active=true]:bg-fd-primary/10 data-[active=true]:font-medium data-[active=true]:text-fd-primary"
          >
            {s.title}
          </Link>
        );
      })}
    </nav>
  );
}
