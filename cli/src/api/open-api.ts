/** The part of a JSON Schema that the CLI understands. */
export type Schema = {
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  enum?: unknown[];
  anyOf?: Schema[];
  oneOf?: Schema[];
  $ref?: string;
  description?: string;
  example?: unknown;
  default?: unknown;
  nullable?: boolean;
  format?: string;
};

/** One path or query parameter of an API operation. */
export type Parameter = {
  name: string;
  in: string;
  required?: boolean;
  description?: string;
  schema?: Schema;
};

/** One API operation, with the command that `x-cli` gives it. */
export type OperationObject = {
  tags?: string[];
  summary?: string;
  description?: string;
  security?: Record<string, string[]>[];
  parameters?: Parameter[];
  requestBody?: { required?: boolean; content: Record<string, { schema?: Schema }> };
  "x-cli"?: false | { command?: string };
};

/** The part of an OpenAPI document that the CLI reads. */
export type OpenApiLike = {
  paths?: Record<string, Record<string, OperationObject | undefined> | undefined>;
  components?: { schemas?: Record<string, Schema> };
};
