import type { ReactElement } from "react";

import artwork from "../lib/brand.json";

const artworkWidth = 990;
const artworkHeight = 264;
/** Scale the wordmark proportionally to its target width. */
export function BrandWordmark({ width = 76 }: { width?: number }): ReactElement {
  return (
    <svg
      aria-hidden="true"
      className="apigate-size-wordmark"
      width={width}
      height={(width * artworkHeight) / artworkWidth}
      viewBox="0 0 990 264"
      fill="currentColor"
    >
      <path fillRule="evenodd" d={artwork.wordmark} />
    </svg>
  );
}
