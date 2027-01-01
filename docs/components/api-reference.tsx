"use client";
import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";

import scalarConfig from "@/lib/scalar-config.json";
import { SCALAR_BUNDLE_URL } from "@/lib/site";

type CreateApiReference = (
  element: HTMLElement,
  config: Record<string, unknown>,
) => { destroy?: () => void };

const FONT_CSS = `
@font-face { font-family: "Geist Variable"; font-style: normal; font-display: swap; font-weight: 100 900; src: url(/assets/scalar/geist.woff2) format("woff2"); }
:root { --scalar-font: "Geist Variable", ui-sans-serif, system-ui, sans-serif; }
`;

/** Scalar's mobile menu button: its label flips between "Open Menu" and "Close Menu". */
const closeMenuButton = (root: HTMLElement) =>
  [...root.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === "Close Menu",
  );

/** Scalar, self-hosted: its bundle comes from our own /assets/scalar and it reads our own /api/openapi.json. */
export function ApiReference() {
  const host = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let app: { destroy?: () => void } | undefined;
    let cancelled = false;
    void (
      import(/* webpackIgnore: true */ /* turbopackIgnore: true */ SCALAR_BUNDLE_URL) as Promise<{
        createApiReference: CreateApiReference;
      }>
    ).then(({ createApiReference }) => {
      if (cancelled) return;
      element.replaceChildren();
      app = createApiReference(element, {
        ...scalarConfig,
        customCss: FONT_CSS,
        forceDarkModeState: dark ? "dark" : "light",
      });
    });
    return () => {
      cancelled = true;
      app?.destroy?.();
    };
  }, [dark]);

  // On mobile Scalar closes its menu after an operation link but not after a section (tag) link, so the menu stays over the
  // section it just scrolled to (issue #136). After any menu link, close the menu if Scalar left it open.
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href^='#']") : null;
      if (!link || !closeMenuButton(element)) return;
      window.setTimeout(() => closeMenuButton(element)?.click(), 100);
    };
    element.addEventListener("click", onClick);
    return () => element.removeEventListener("click", onClick);
  }, []);

  // Scalar fills the layout's full-width content row (under the shared header); its sticky parts sit below that header.
  return (
    <div
      ref={host}
      id="scalar-root"
      className="min-h-[60vh]"
      style={{
        gridArea: "3 / 1 / 4 / -1",
        ["--scalar-custom-header-height" as string]: "var(--fd-docs-row-2, 96px)",
      }}
    />
  );
}
