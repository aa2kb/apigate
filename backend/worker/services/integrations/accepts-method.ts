/** True when a route takes calls with this method. ANY takes every method, and a GET route also answers HEAD. */
export function acceptsMethod(routeMethod: string, method: string): boolean {
  return (
    routeMethod === "ANY" || routeMethod === method || (method === "HEAD" && routeMethod === "GET")
  );
}
