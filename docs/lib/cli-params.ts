export type Params = { slug?: string[] };
export type Props = { params: Promise<Params> };

/** Prefix a relative slug with its command group. */
export async function cliParams(params: Promise<Params>): Promise<Params> {
  const { slug = [] } = await params;
  return { slug: ["cli", ...slug] };
}
