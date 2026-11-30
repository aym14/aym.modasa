/* Masking for the one unauthenticated endpoint that returns a profile.
 *
 * `verify_mobile` exists so the registration form can be pre-filled. It is
 * called before any OTP, so whatever it returns is available to anyone who can
 * type ten digits. Full name + father name + address + occupation + email is a
 * complete identity, which is why the shipped code leaked it.
 *
 * The rule now: before the OTP proves ownership of that email, the reply carries
 * only enough for a person to recognise their own record —
 *   name        first word + initial          "Rameshbhai P."
 *   fatherName  first word + initial          "Manibhai S."
 *   address     ""                            never guessed, never needed to recognise
 *   occupation  ""                            same
 *   email       first letter + *** + domain   "r***@gmail.com"
 *
 * The unmasked values are returned by `complete_registration`-time reads, i.e.
 * only after `/auth/v1/verify` accepted a code sent to that address.
 */

/** True for a string that looks like an email address. */
export function looksLikeEmail(value: unknown): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

/**
 * "Rameshbhai Kumar Patel" -> "Rameshbhai P."
 * A one-word name is kept, because truncating it to an initial would make the
 * record unrecognisable for the person who owns it.
 */
export function maskName(value: unknown): string {
  const words = String(value || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  if (words.length === 1) return words[0].slice(0, 40);
  return words[0].slice(0, 40) + ' ' + words[words.length - 1].charAt(0).toUpperCase() + '.';
}

/**
 * "ramesh.patel@gmail.com" -> "r***@gmail.com"
 * The local part never leaves more than one character, and the domain is kept
 * because that is what tells the owner which inbox to open.
 */
export function maskEmail(value: unknown): string {
  const text = String(value || '').trim().toLowerCase();
  if (!looksLikeEmail(text)) return '';
  const at = text.lastIndexOf('@');
  const local = text.slice(0, at);
  const domain = text.slice(at + 1);
  if (!local) return '***@' + domain;
  return local.charAt(0) + '***@' + domain;
}

export type MaskedProfile = {
  name: string;
  fatherName: string;
  address: string;
  occupation: string;
  email: string;
};

/**
 * What `verify_mobile` may show: enough to say "this is you", not enough to
 * collect. Address and occupation are blank on purpose — neither helps somebody
 * confirm their own record, and both are the most sensitive fields.
 */
export function maskRegistrationProfile(party: {
  name?: unknown;
  fatherName?: unknown;
  email?: unknown;
}): MaskedProfile {
  return {
    name: maskName(party && party.name),
    fatherName: maskName(party && party.fatherName),
    address: '',
    occupation: '',
    email: maskEmail(party && party.email),
  };
}
