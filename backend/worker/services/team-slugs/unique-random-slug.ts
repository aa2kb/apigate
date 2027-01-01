import type { Db } from "../../../db/client";
import { randomSlug } from "../../lib/slugs";
import { slugTaken } from "./slug-taken";
import { zoneProblemForGateway } from "./zone-problem-for-gateway";

/** A random label no other team uses (for new teams). */
export async function uniqueRandomSlug(db: Db): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const slug = randomSlug();
    if (zoneProblemForGateway(slug) === null && !(await slugTaken(db, slug))) return slug;
  }
  throw new Error("Couldn't pick a free team domain");
}
