/** Order and wording of the command groups (the first word after `apigate`). */
export const GROUPS: Readonly<Record<string, { title: string; about: string }>> = {
  integrations: {
    title: "integrations",
    about:
      "Endpoints: a destination URL, the authentication it uses, its own route, limits and logging, and request and response rules.",
  },
  connections: {
    title: "connections",
    about:
      "Authentication: reusable connections (OAuth, API key, Bearer, Basic) that several endpoints share.",
  },
  keys: { title: "keys", about: "Gateway keys (`sgw_…`) that callers send to the router." },
  teams: {
    title: "teams",
    about: "Teams: create, rename, delete and list the ones you belong to.",
  },
  members: { title: "members", about: "People in a team, their roles and invitations." },
  invitations: { title: "invitations", about: "Invitations you received." },
  gateways: {
    title: "gateways",
    about: "Create gateways, attach shared endpoints and keys, and inspect upstream relationships.",
  },
  branding: {
    title: "branding",
    about:
      "Set the workspace logo, public header and colours. Use --public-header=false to hide the header and --custom-colors=false to use stock colours.",
  },
  sharing: {
    title: "sharing",
    about:
      "Look up creators and team members who can see a list entry. This does not grant access.",
  },
  domains: { title: "domains", about: "Default addresses and custom domains for each gateway." },
  analytics: { title: "analytics", about: "Traffic and logs of a team's gateway." },
  users: {
    title: "users",
    about:
      "List and inspect team users. Admins can erase profiles and set retention. See [Users](/guides/users).",
  },
  identity: {
    title: "identity",
    about: "Preview and configure one endpoint’s identity mapping. See [Users](/guides/users).",
  },
  discovery: {
    title: "discovery",
    about:
      "Discover APIs per endpoint, review 24-hour traffic, create groups, assign routes and control daily review. Use --enabled=false to pause.",
  },
  groups: {
    title: "groups",
    about: "Path groups: fold paths that differ in an ID or a name into one API in Analytics.",
  },
  activity: { title: "activity", about: "The team's audit log." },
  tokens: {
    title: "tokens",
    about: "Your personal API tokens (`apt_…`), used by this CLI and by scripts.",
  },
  me: { title: "me", about: "Your profile and photo." },
  providers: { title: "providers", about: "Provider presets for new endpoints." },
  oauth: { title: "oauth", about: "The OAuth callback every provider redirects to." },
  call: { title: "call", about: "Send a request through a team's gateway with a gateway key." },
  health: { title: "health", about: "Is the service up." },
};
