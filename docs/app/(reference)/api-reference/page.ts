import type { Metadata } from "next";

export { ApiReferencePage as default } from "@/components/api-reference-page";

export const metadata: Metadata = {
  title: "API Reference",
  description:
    "Every endpoint of the APIGate API, with request examples in curl and the apigate CLI.",
};
