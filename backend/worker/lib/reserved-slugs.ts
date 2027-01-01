import usernames from "./username-blocklist.json";
import labels from "./zone.json";

// The Big Username Blocklist (MIT, see NOTICE) also contains file names and DNS
// labels with punctuation. Reject them verbatim and reserve their usable forms.
const originals: ReadonlySet<string> = new Set(usernames);
const infrastructure =
  `api app assets admin auth backup beta cdn cloud console dashboard db dev dns docs edge
  email files ftp gateway git gw host imap internal ldap login mail mx node ns ntp origin pop pop3
  preview proxy relay router sandbox server sftp smtp sql srv ssh staging static status support system
  test tunnel vpn web webhook worker workers ws www`.split(/\s+/);
const protectedWords =
  `accounts api-gateway billing health healthz help localhost oauth okta owner password
  postmaster privacy production robots root security signup stripe webhooks abuse fraud helpdesk impersonation
  moderator payments recovery reset spam staff superuser sysadmin trust verification verify webmaster
  fuck shit asshole bastard bitch cunt nazi nigger faggot rape scam scammer malware ransomware phishing`.split(
    /\s+/,
  );

export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  ...labels.map((label) => label.toLowerCase()),
  ...infrastructure,
  ...protectedWords,
  ...usernames.map((username) =>
    username
      .toLowerCase()
      .replace(/^[._]+/, "")
      .replaceAll(".", "-"),
  ),
]);

export const RESERVED_PARTS = [
  "apigate",
  "agenticpages",
  "agenticid",
  "mixingmoons",
  "cloudflare",
  "paypal",
  "microsoft",
  "google",
  "github",
  "official",
  "phishing",
  "amazon",
  "apple",
  "facebook",
  "instagram",
  "linkedin",
  "netflix",
  "whatsapp",
  "twitter",
  "dropbox",
  "youtube",
  "stripe",
  "windows",
  "outlook",
  "salesforce",
  "shopify",
  "tiktok",
  "discord",
  "telegram",
  "amazonaws",
  "azure",
  "gmail",
  "clerk",
  "okta",
  "vercel",
  "gitlab",
];
const numbered = new RegExp(`^(?:v|${infrastructure.join("|")})-?[0-9]+$`);
const skeleton = (label: string): string =>
  label
    .replaceAll("-", "")
    .replaceAll(/[1l]/g, "i")
    .replaceAll("0", "o")
    .replaceAll("3", "e")
    .replaceAll("4", "a")
    .replaceAll("5", "s")
    .replaceAll("7", "t")
    .replaceAll("8", "b");
const brands = RESERVED_PARTS.map((brand) => skeleton(brand));

/** Checks normalized labels against protected words, infrastructure and brand look-alikes. */
export function isReservedSlug(value: string): boolean {
  const slug = value.trim().toLowerCase();
  if (
    slug.startsWith("xn--") ||
    originals.has(slug) ||
    RESERVED_SLUGS.has(slug) ||
    numbered.test(slug)
  ) {
    return true;
  }
  const folded = skeleton(slug);
  return brands.some((brand) => folded.includes(brand));
}
