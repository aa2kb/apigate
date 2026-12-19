import { DocPage, docMetadata, isCliSlug } from "@/components/doc-page";
import { source } from "@/lib/source";

export default DocPage;
export const generateMetadata = docMetadata;

/** Every page except the CLI reference, which has its own route group (`app/(cli)`). */
export function generateStaticParams() {
  return source.generateParams().filter((p) => !isCliSlug(p.slug));
}
