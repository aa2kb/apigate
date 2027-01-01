import type { Metadata } from "next";

import { docMetadata } from "@/lib/doc-metadata";

import { cliParams } from "./cli-params";
import type { Props } from "./cli-params";

/** Use the same page for the title and description. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return docMetadata({ params: cliParams(params) });
}
