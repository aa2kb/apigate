export type StoredRule = {
  automatic: boolean;
  kind: "person" | "service";
  jwt?: { header: string; issuer: string; audience: string; publicKey: string } | undefined;
  server?: { keyId: string; namespace: string; overwritesClientInput: true } | undefined;
  fields: Partial<
    Record<
      "id" | "email" | "displayName" | "firstName" | "lastName",
      { from: "header" | "query" | "jwt" | "body"; path: string } | undefined
    >
  >;
};
