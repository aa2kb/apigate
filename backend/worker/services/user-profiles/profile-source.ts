import type { Db } from "../../../db/client";
import type { Cipher } from "../../lib/crypto";

/** Where a team's user profiles are stored, and the cipher that opens their fields. */
export type ProfileSource = {
  readonly db: Db;
  readonly cipher: Cipher;
  readonly teamId: string;
};
