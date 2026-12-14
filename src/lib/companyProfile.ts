export const COMPANY_DEFAULT_ADDRESS = "Jl. Melur No. 9, Pangkalan Jati, Cinere, Depok";
export const COMPANY_DEFAULT_EMAIL = "timetraveldnb@gmail.com";

const LEGACY_PLACEHOLDER_ADDRESSES = new Set([
  "jl. arsitektur no. 123, jakarta selatan",
  "jl. arsitektur no. 123, jakarta",
]);

const LEGACY_PLACEHOLDER_PHONES = new Set([
  "021-12345678",
]);

const LEGACY_PLACEHOLDER_EMAILS = new Set([
  "info@timetraveldesign.com",
]);

export function normalizeOrganizationContact<
  T extends {
    address?: string | null;
    phone?: string | null;
    email?: string | null;
  },
>(org: T): T & { address: string; phone: string | null; email: string } {
  const rawAddress = org.address?.trim() || "";
  const rawPhone = org.phone?.trim() || "";
  const rawEmail = org.email?.trim() || "";

  const address = !rawAddress || LEGACY_PLACEHOLDER_ADDRESSES.has(rawAddress.toLowerCase())
    ? COMPANY_DEFAULT_ADDRESS
    : rawAddress;

  const phone = !rawPhone || LEGACY_PLACEHOLDER_PHONES.has(rawPhone.toLowerCase())
    ? null
    : rawPhone;

  const email = !rawEmail || LEGACY_PLACEHOLDER_EMAILS.has(rawEmail.toLowerCase())
    ? COMPANY_DEFAULT_EMAIL
    : rawEmail;

  return {
    ...org,
    address,
    phone,
    email,
  };
}
