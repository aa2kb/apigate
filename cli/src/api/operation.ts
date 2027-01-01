/** How the text of a flag becomes a JSON value. */
export type FieldKind = "string" | "number" | "boolean" | "json";

/** One argument or flag of a command. */
export type Field = {
  name: string;
  flag: string;
  kind: FieldKind;
  required: boolean;
  nullable: boolean;
  description?: string | undefined;
  example?: unknown;
  choices?: string[] | undefined;
};

/** One API operation as a command. */
export type Operation = {
  command: string[];
  method: string;
  path: string;
  summary: string;
  description: string;
  tag: string;
  auth: "none" | "token" | "gatewayKey";
  /** The path has {teamId}: given as --team. */
  teamScoped: boolean;
  teamExample: string;
  /** Other path parameters, in path order: positional arguments. */
  positional: Field[];
  query: Field[];
  /** Fields of a JSON body (flags). */
  body: Field[];
  jsonBody: boolean;
  /** Content type of a raw (file) body, sent from --file. */
  rawBody: string | null;
};
