import type { ReactElement } from "react";

import { DocPage } from "@/components/doc-page";
import { cliParams } from "@/lib/cli-params";
import type { Props } from "@/lib/cli-params";

export { generateMetadata } from "@/lib/cli-metadata";
export { generateStaticParams } from "@/lib/cli-routes";

/** Render a CLI page from the shared documentation source. */
export default async function Page({ params }: Props): Promise<ReactElement> {
  return DocPage({ params: cliParams(params) });
}
