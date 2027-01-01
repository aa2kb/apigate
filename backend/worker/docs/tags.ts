/** OpenAPI tags in reading order, with one-line descriptions (Scalar sidebar and /llms.txt sections). */
export const API_TAGS = [
  {
    name: "Gateway",
    description: "Call a connected API through the router with a gateway key; OAuth callback.",
  },
  { name: "Gateways", description: "Manage gateway addresses, assignments and shared resources." },
  {
    name: "Gateway keys",
    description: "Create, reveal and delete `sgw_…` keys for an integration.",
  },
  {
    name: "Endpoints",
    description:
      "Gateway endpoints: destination URL, optional OAuth connection, route, timeout, rate limit, browser origins and logging.",
  },
  {
    name: "Authentication",
    description:
      "OAuth connections shared by endpoints: sign in, reauthorize, test, refresh, disconnect.",
  },
  { name: "Analytics", description: "Traffic, APIs called, request logs and the network map." },
  {
    name: "Users",
    description: "Observed users, usage, retention and endpoint identity settings.",
  },
  {
    name: "API discovery",
    description:
      "Explore 24-hour API metrics by endpoint and gateway, assign routes and manage automatic grouping.",
  },
  {
    name: "Path groups",
    description:
      "Rules that fold request paths such as /task/8841/dessert into one route, with a live preview and drafts from samples or a description.",
  },
  { name: "Teams", description: "Teams you belong to." },
  { name: "Members", description: "Team members, roles and invitations." },
  { name: "Domains", description: "Team domain (`{slug}.apigate.dev`) and custom domains." },
  { name: "Activity", description: "Team activity log." },
  { name: "Me", description: "The signed-in user, onboarding, invitations and profile photo." },
  { name: "System", description: "Health check." },
] as const;
