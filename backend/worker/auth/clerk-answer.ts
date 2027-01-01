/** The JSON of a successful answer of the Clerk API. */
export async function clerkAnswer(response: Response): Promise<unknown> {
  if (response.status !== 200) throw new Error("Directory unavailable");
  return response.json();
}
