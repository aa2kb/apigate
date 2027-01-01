/**
 * Endpoint customization: header and JSON-body rules for the request sent to the origin and for the response
 * returned to the caller. Pure functions only, so the gateway, the preview API and the tests share one behaviour.
 */

export { applyBodyRules } from "./transform/apply-body-rules";
export { applyHeaderRules } from "./transform/apply-header-rules";
export { emptyTransform } from "./transform/empty-transform";
export { isJsonContentType } from "./transform/is-json-content-type";
export { normalizeTransform } from "./transform/normalize-transform";
export { parseStoredTransform } from "./transform/parse-stored-transform";
export { validateTransform } from "./transform/validate-transform";
export type { Direction, RuleIssue, RuleResult, Transform } from "./transform/model";
