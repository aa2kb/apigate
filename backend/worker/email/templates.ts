import { accentText } from "../services/branding";
import type { theme } from "../services/branding";
import type { OutgoingEmail } from "./send";

export const PRODUCT_NAME = "APIGate";

const escape = (value: string) =>
  value.replaceAll(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!,
  );

function header(d: InvitationDetails) {
  const brand = d.branding;
  if (!brand?.publicHeader) return "";
  const logo = brand.logoUrl
    ? `<img src="${escape(new URL(brand.logoUrl, d.signInUrl).href)}" width="120" height="32" alt="" style="vertical-align:middle;margin-right:12px">`
    : "";
  return `<div style="background:${brand.headerBackground};color:${brand.headerText};padding:16px;margin-bottom:20px">${logo}<strong>${escape(d.teamName)}</strong></div>`;
}

function layout(d: InvitationDetails, paragraphs: string[]): string {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${p}</p>`).join("");
  return `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#171717;max-width:480px">${header(d)}${body}<p style="margin:24px 0 0;color:#737373;font-size:13px">${PRODUCT_NAME}</p></div>`;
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
export function invitationEmail(d: InvitationDetails): OutgoingEmail {
  const accent = d.branding?.customColors ? d.branding.accentColor : "#171717";
  return {
    to: d.to,
    subject: `${d.inviterName} invited you to ${d.teamName}`,
    text: `${d.inviterName} invited you to join the team "${d.teamName}" as ${d.role} on ${PRODUCT_NAME}.\nSign in with this email address to accept: ${d.signInUrl}\nThe invitation expires in 7 days.`,
    html: layout(d, [
      `${escape(d.inviterName)} invited you to join the team <strong>${escape(d.teamName)}</strong> as ${escape(d.role)}.`,
      `<a href="${escape(d.signInUrl)}" style="display:inline-block;background:${accent};color:${accentText(accent)};text-decoration:none;padding:10px 16px;border-radius:6px">Sign in to accept</a>`,
      `Sign in with this email address. The invitation expires in 7 days.`,
    ]),
  };
}
