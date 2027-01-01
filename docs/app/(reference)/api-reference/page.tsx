import type { Metadata } from "next";

import { ApiReference } from "@/components/api-reference";

export const metadata: Metadata = {
  title: "API Reference",
  description:
    "Every endpoint of the APIGate API, with request examples in curl and the apigate CLI.",
};

export default function Page() {
  return <ApiReference />;
}
