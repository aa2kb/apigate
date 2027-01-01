type TestProfile = {
  id: string;
  updated_at: number;
  banned: boolean;
  locked: boolean;
  first_name: string;
  last_name: string;
  primary_email_address_id: string;
  email_addresses: { id: string; email_address: string; verification?: { status: string } }[];
};
/** Make a Clerk directory entry with a verified primary address. */
export function profile(id: string, at = Date.now()): TestProfile {
  return {
    id,
    updated_at: at,
    banned: false,
    locked: false,
    first_name: "First",
    last_name: "Last",
    primary_email_address_id: "primary",
    email_addresses: [
      { id: "unused", email_address: "wrong@example.com" },
      { id: "primary", email_address: `${id}@example.com`, verification: { status: "verified" } },
    ],
  };
}
