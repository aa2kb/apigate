import type { Metadata } from "next";
import { notFound } from "next/navigation";

import type { DocParams } from "@/components/doc-page";
import { source } from "@/lib/source";

/** Read the title and description for a guide or CLI command. */
export async function docMetadata({ params }: { params: Promise<DocParams> }): Promise<Metadata> {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) notFound();
  return { title: page.data.title, description: page.data.description };
}
