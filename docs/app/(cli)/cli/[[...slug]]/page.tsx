import { DocPage, docMetadata } from "@/components/doc-page";
import { source } from "@/lib/source";

export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  return DocPage({ params: params.then((p) => ({ slug: ["cli", ...(p.slug ?? [])] })) });
}

export async function generateMetadata({ params }: { params: Promise<{ slug?: string[] }> }) {
  return docMetadata({ params: params.then((p) => ({ slug: ["cli", ...(p.slug ?? [])] })) });
}

export function generateStaticParams() {
  return source
    .generateParams()
    .filter((p) => p.slug?.[0] === "cli")
    .map((p) => ({ slug: p.slug.slice(1) }));
}
