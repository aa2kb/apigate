import type { Metadata } from "next";
import type { ReactElement } from "react";

import { ApiReference } from "@/components/api-reference";

export const metadata: Metadata = {
  title: "API Reference",
  description:
    "Every endpoint of the APIGate API, with request examples in curl and the apigate CLI.",
};

/** Display the self-hosted API reference. */
export default function Page(): ReactElement {
  return <ApiReference />;
}
