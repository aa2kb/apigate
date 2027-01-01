import type { ComponentProps, ReactElement } from "react";

import artwork from "../lib/brand.json";

/** Display the gate over its square tile. */
export function BrandBox({ className = "", ...props }: ComponentProps<"svg">): ReactElement {
  return (
    <svg
      aria-hidden="true"
      width="24"
      height="24"
      className={`apigate-box ${className}`}
      viewBox="-257.25 -257.25 1200.5 1200.5"
      fill="currentColor"
      {...props}
    >
      <path d={artwork.tile} />
      <path fillRule="evenodd" d={artwork.gate} />
    </svg>
  );
}
