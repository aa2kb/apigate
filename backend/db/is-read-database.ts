import { readMark } from "./read-mark";

/** Identify handles that must skip maintenance writes. */
export const isReadDatabase = (db: object): boolean => readMark in db;
