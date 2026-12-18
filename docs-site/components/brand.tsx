import type { ComponentProps } from "react";
import artwork from "../lib/brand.json";

// The host supplies the existing cut tile in the navigation and team switcher.
export function BrandMarkIcon(props: ComponentProps<"svg">) {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 686 686" fill="currentColor" {...props}>
      <path fillRule="evenodd" d={artwork.gate} />
    </svg>
  );
}

export function BrandWordmark({ width = 76 }: { width?: number }) {
  return (
    <svg aria-hidden="true" className="apigate-size-wordmark" width={width} height={width * 264 / 990} viewBox="0 0 990 264" fill="currentColor">
      <path fillRule="evenodd" d={artwork.wordmark} />
    </svg>
  );
}

export function BrandBox(props: ComponentProps<"svg">) {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="-257.25 -257.25 1200.5 1200.5" fill="currentColor" {...props}>
      <path fillRule="evenodd" d={artwork.tile + artwork.gate} />
    </svg>
  );
}
