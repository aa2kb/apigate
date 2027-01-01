import { accentText } from "../services/branding";
import type { theme } from "../services/branding";
import type { OutgoingEmail } from "./send";

export const PRODUCT_NAME = "APIGate";

const ENTITIES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escape = (value: string): string =>
  value.replaceAll(/[&<>"']/g, (character) => ENTITIES[character] ?? character);

function header(details: InvitationDetails): string {
  const brand = details.branding;
  if (!brand?.publicHeader) return "";
  const logo = brand.logoUrl
    ? `<img src="${escape(new URL(brand.logoUrl, details.signInUrl).href)}" width="120" height="32" alt="" style="vertical-align:middle;margin-right:12px">`
    : "";
  return `<div style="background:${brand.headerBackground};color:${brand.headerText};padding:16px;margin-bottom:20px">${logo}<strong>${escape(details.teamName)}</strong></div>`;
}

function layout(details: InvitationDetails, paragraphs: string[]): string {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${p}</p>`).join("");
  return `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#171717;max-width:480px">${header(details)}${body}<p style="margin:24px 0 0;color:#737373;font-size:13px">${PRODUCT_NAME}</p></div>`;
}

export type InvitationDetails = {
  to: string;
  teamName: string;
  inviterName: string;
  role: string;
  signInUrl: string;
  branding?: ReturnType<typeof theme>;
};

/** "Ana invited you to Acme" with a sign-in link pre-filled with the email. */
export function invitationEmail(details: InvitationDetails): OutgoingEmail {
  const accent = details.branding?.customColors ? details.branding.accentColor : "#171717";
  return {
    to: details.to,
    subject: `${details.inviterName} invited you to ${details.teamName}`,
    text: `${details.inviterName} invited you to join the team "${details.teamName}" as ${details.role} on ${PRODUCT_NAME}.\nSign in with this email address to accept: ${details.signInUrl}\nThe invitation expires in 7 days.`,
    html: layout(details, [
      `${escape(details.inviterName)} invited you to join the team <strong>${escape(details.teamName)}</strong> as ${escape(details.role)}.`,
      `<a href="${escape(details.signInUrl)}" style="display:inline-block;background:${accent};color:${accentText(accent)};text-decoration:none;padding:10px 16px;border-radius:6px">Sign in to accept</a>`,
      `Sign in with this email address. The invitation expires in 7 days.`,
    ]),
  };
}
