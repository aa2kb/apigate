import type { ReactElement } from "react";

import { DocPage } from "@/components/doc-page";
import { cliParams } from "@/lib/cli-params";
import type { Props } from "@/lib/cli-params";

/** Render a CLI page from the shared documentation source. */
export async function CliPage({ params }: Props): Promise<ReactElement> {
  return DocPage({ params: cliParams(params) });
}
