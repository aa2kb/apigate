import { source } from "@/lib/source";

/** Strip the CLI group prefix before generating route parameters. */
export function generateStaticParams(): { slug: string[] }[] {
  return source
    .generateParams()
    .filter(({ slug }) => slug[0] === "cli")
    .map(({ slug }) => ({ slug: slug.slice(1) }));
}
