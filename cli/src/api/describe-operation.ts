import { replyText } from "../reply-text.ts";
import { describeField } from "./describe-field.ts";
import type { OpenApiLike, OperationObject, Parameter } from "./open-api.ts";
import type { Field, Operation } from "./operation.ts";
import { resolveSchema } from "./resolve-schema.ts";

/** Where an operation sits in the document, and the command it has. */
export type OperationSource = {
  readonly command: string;
  readonly method: string;
  readonly operation: OperationObject;
  readonly path: string;
};

const EXAMPLE_TEAM = "tm_8f2k3j9d0s1a7q4w";

function requiredAuth({ security = [] }: OperationObject): Operation["auth"] {
  const schemes = security.flatMap((scheme) => Object.keys(scheme));
  if (schemes.includes("gatewayKey")) return "gatewayKey";
  return schemes.length > 0 ? "token" : "none";
}

function findPathParameter({ parameters }: OperationObject, name: string): Parameter | undefined {
  return parameters?.find((parameter) => parameter.in === "path" && parameter.name === name);
}

type PathFields = Pick<Operation, "positional" | "teamExample" | "teamScoped">;

function describePath(document: OpenApiLike, { operation, path }: OperationSource): PathFields {
  const names = [...path.matchAll(/\{(\w+)\}/g)].map(([, name = ""]) => name);
  const positional = names
    .filter((name) => name !== "teamId")
    .map((name) => {
      const parameter = findPathParameter(operation, name);
      const { description, schema } = parameter ?? {};
      return describeField(document, { description, name, required: true, schema });
    });
  const team = findPathParameter(operation, "teamId");
  return {
    positional,
    teamExample: replyText(team?.schema?.example, EXAMPLE_TEAM),
    teamScoped: names.includes("teamId"),
  };
}

function describeQuery(document: OpenApiLike, { parameters = [] }: OperationObject): Field[] {
  return parameters
    .filter((parameter) => parameter.in === "query")
    .map(({ description, name, required, schema }) =>
      describeField(document, { description, name, required: required === true, schema }),
    );
}

type BodyFields = Pick<Operation, "body" | "jsonBody" | "rawBody">;

function describeBody(document: OpenApiLike, { requestBody }: OperationObject): BodyFields {
  const content = requestBody?.content ?? {};
  const schema = content["application/json"]?.schema;
  const { properties = {}, required = [] } = schema ? resolveSchema(document, schema) : {};
  return {
    body: Object.entries(properties).map(([name, property]) =>
      describeField(document, { name, required: required.includes(name), schema: property }),
    ),
    jsonBody: Boolean(schema),
    rawBody: Object.keys(content).find((type) => type !== "application/json") ?? null,
  };
}

/** Turns one API operation into its command, arguments and flags. */
export function describeOperation(document: OpenApiLike, source: OperationSource): Operation {
  const { command, method, operation, path } = source;
  return {
    command: command.split(" "),
    method: method.toUpperCase(),
    path,
    summary: operation.summary ?? "",
    description: operation.description ?? "",
    tag: operation.tags?.[0] ?? "",
    auth: requiredAuth(operation),
    query: describeQuery(document, operation),
    ...describePath(document, source),
    ...describeBody(document, operation),
  };
}
