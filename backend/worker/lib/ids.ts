import { randomId } from "./random-id";

export type IdPrefix = "us" | "tm" | "ti" | "in" | "cn" | "gk" | "ev" | "td" | "at" | "pg" | "gw";

/** Prefixed id such as `tm_k3j…`. Team and integration ids appear in gateway URLs. */
export function newId(prefix: IdPrefix): string {
  return `${prefix}_${randomId(16)}`;
}

export { defaultGatewayId } from "./default-gateway-id";
export { isId } from "./is-id";
export { randomSecret } from "./random-secret";
export { randomId } from "./random-id";
