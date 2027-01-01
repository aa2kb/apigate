"use client";
import { useTheme } from "next-themes";
import type { ReactElement } from "react";
import { useEffect, useRef } from "react";

import scalarConfig from "@/lib/scalar-config.json";
import { SCALAR_BUNDLE_URL } from "@/lib/site";

import { scalarFactory } from "./scalar-factory";

function hasCleanup(app: unknown): app is { destroy: () => void } {
  if (typeof app !== "object" || app === null || !("destroy" in app)) return false;
  if (app.destroy == null) return false;
  if (typeof app.destroy !== "function") throw new TypeError("app?.destroy is not a function");
  return true;
}

const FONT_CSS = `
@font-face { font-family: "Geist Variable"; font-style: normal; font-display: swap; font-weight: 100 900; src: url(/assets/scalar/geist.woff2) format("woff2"); }
:root { --scalar-font: "Geist Variable", ui-sans-serif, system-ui, sans-serif; }
`;

/** Scalar's mobile menu button: its label flips between "Open Menu" and "Close Menu". */
const closeMenuButton = (root: HTMLElement): HTMLButtonElement | undefined =>
  [...root.querySelectorAll("button")].find((button) => button.textContent.trim() === "Close Menu");

/** Scalar, self-hosted: its bundle comes from our own /assets/scalar and it reads our own /api/openapi.json. */
export function ApiReference(): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let app: unknown;
    let cancelled = false;
    const mount = async (): Promise<void> => {
      const bundle: unknown = await import(
        /* webpackIgnore: true */ /* turbopackIgnore: true */ SCALAR_BUNDLE_URL
      );
      if (cancelled) return;
      element.replaceChildren();
      const createApiReference = scalarFactory(bundle);
      app = createApiReference(element, {
        ...scalarConfig,
        customCss: FONT_CSS,
        forceDarkModeState: dark ? "dark" : "light",
      });
    };
    void mount();
    return () => {
      cancelled = true;
      if (hasCleanup(app)) app.destroy();
    };
  }, [dark]);

  // On mobile Scalar closes its menu after an operation link but not after a section (tag) link, so the menu stays over the
  // section it just scrolled to (issue #136). After any menu link, close the menu if Scalar left it open.
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const onClick = (event: MouseEvent): void => {
      const link = event.target instanceof Element ? event.target.closest("a[href^='#']") : null;
      if (!link || !closeMenuButton(element)) return;
      window.setTimeout(() => closeMenuButton(element)?.click(), 100);
    };
    element.addEventListener("click", onClick);
    return () => element.removeEventListener("click", onClick);
  }, []);

  // Scalar fills the layout's full-width content row (under the shared header); its sticky parts sit below that header.
  const style = {
    gridArea: "3 / 1 / 4 / -1",
    "--scalar-custom-header-height": "var(--fd-docs-row-2, 96px)",
  };
  return <div ref={host} id="scalar-root" className="min-h-[60vh]" style={style} />;
}
