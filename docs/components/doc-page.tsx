import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/notebook/page";
import { createRelativeLink } from "fumadocs-ui/mdx";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";

import { getMDXComponents } from "@/components/mdx";
import { source } from "@/lib/source";

export type DocParams = { slug?: string[] };
type Props = { params: Promise<DocParams> };

/** The page body shared by the guides and the CLI reference; each section has its own route so its layout knows the active tab. */
export async function DocPage({ params }: Props): Promise<ReactElement> {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) notFound();
  const { body: Content, toc } = await page.data.load();
  return (
    <DocsPage toc={toc} full={page.data.full}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription>{page.data.description}</DocsDescription>
      <DocsBody>
        <Content components={getMDXComponents({ a: createRelativeLink(source, page) })} />
      </DocsBody>
    </DocsPage>
  );
}
