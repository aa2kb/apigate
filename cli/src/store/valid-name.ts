/** Workspace names: letters, digits, dot, dash and underscore, starting with a letter or digit, up to 64 characters. */
export function validName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(name);
}
