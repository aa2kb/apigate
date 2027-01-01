import type { Db } from "../../db/client";

/** The active database transaction passed to service operations. */
export type ServiceTransaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
