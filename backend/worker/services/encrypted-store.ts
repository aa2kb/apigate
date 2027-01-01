import type { Db } from "../../db/client";
import type { Cipher } from "../lib/crypto";

/** The database with the cipher that protects the secrets in it. */
export type EncryptedStore = { db: Db; cipher: Cipher };
