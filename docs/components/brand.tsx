import type { ComponentProps, ReactElement } from "react";

import "./brand.css";
import artwork from "../lib/brand.json";

/** Render the gate icon in the documentation header. */
export function BrandMarkIcon(props: ComponentProps<"svg">): ReactElement {
  return (
    <svg
      aria-hidden="true"
      width="24"
      height="24"
      data-apigate-gate=""
      viewBox="0 0 686 686"
      fill="currentColor"
      {...props}
    >
      <path fillRule="evenodd" d={artwork.gate} />
    </svg>
  );
}

export { BrandWordmark } from "./brand-wordmark";
export { BrandBox } from "./brand-box";
