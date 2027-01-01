import { source } from "@/lib/source";

export { DocPage as default } from "@/components/doc-page";
export { docMetadata as generateMetadata } from "@/lib/doc-metadata";

/** Every page except the CLI reference, which has its own route group (`app/(cli)`). */
export function generateStaticParams(): (Record<"slug", string[]> & Record<"lang", string>)[] {
  return source.generateParams().filter(({ slug }) => slug[0] !== "cli");
}
