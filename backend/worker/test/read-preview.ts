import { TransformPreviewSchema } from "../schemas-rules";
import { readReply } from "./read-reply";

/** Check a preview reply against the schema used by the route. */
export const readPreview = (
  res: Response,
): Promise<ReturnType<typeof TransformPreviewSchema.parse>> =>
  readReply(res, TransformPreviewSchema);
