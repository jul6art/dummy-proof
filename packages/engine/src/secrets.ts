/** The forms that keys have by the choice of who gives them, and an address that carries a password. */
const forms = [
  /\bgh[pousr]_[A-Za-z0-9]{30}|\bgithub_pat_\w{22}|\bglpat-[\w-]{20}|\bnpm_[A-Za-z0-9]{36}/,
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b|\bAIza[\w-]{35}/,
  /\bxox[abeoprs]-[\w-]{10}|\bsk-[\w-]{20}|\b[rs]k_(live|test)_\w{16}/,
  /\bhf_[A-Za-z0-9]{30}|\bSG\.[\w-]{16,}\.[\w-]{16}|\bdop_v1_[0-9a-f]{40}|\bpypi-[\w-]{40}|\bya29\.[\w-]{20}/,
  /\b\d{8,10}:[\w-]{35}(?![\w-])/,
  /\beyJ[\w-]{10,}\.eyJ[\w-]{10}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY/,
  // A name alone is the usual form of some addresses. As long as this, it is a key.
  /\bhttps?:\/\/[^/\s:@]{20,}@|:\/\/[^/\s:@]*:[^/\s@]+@/,
];

/** Whether a text holds something that looks like a key. It can be wrong, and says nothing of what it does not know. */
export const looksSecret = (text: string): boolean => forms.some((form) => form.test(text));
