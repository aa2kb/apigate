const CREDENTIAL_NAME =
  /authorization|cookie|password|secret|token|credential|(?:gateway|api)[-_]?key|bearer|signature|session|prototype|constructor|private|refresh|assertion|^cf-|^x-forwarded|^proxy-|^host$|^referer$|^origin$|^user-agent$/i;

/** Whether a header or field name can carry a credential or belongs to the connection, so it never identifies a user. */
export function isCredentialName(name: string): boolean {
  return CREDENTIAL_NAME.test(name);
}
