/** What a line can hold that is not for a commit, by the name of the rule that sees it. */
export const secretRules = [
  'code-host-token',
  'cloud-key',
  'payment-key',
  'messaging-token',
  'model-key',
  'package-token',
  'signed-token',
  'private-key',
  'password-in-address',
  'named-secret',
  'secret-file',
] as const;
export type SecretRule = (typeof secretRules)[number];

/** The forms that keys have by the choice of who gives them. */
const forms: Partial<Record<SecretRule, RegExp>> = {
  'code-host-token': /\bgh[pousr]_[A-Za-z0-9]{30}|\bgithub_pat_\w{22}|\bglpat-[\w-]{20}/,
  'cloud-key':
    /\b(AKIA|ASIA)[0-9A-Z]{16}\b|\bAIza[\w-]{35}|\bya29\.[\w-]{20}|\bdop_v1_[0-9a-f]{40}|\bAccountKey=[\w+/]{40}/,
  'payment-key': /\b[rs]k_(live|test)_\w{16}|\bwhsec_\w{24}|\bsq0csp-[\w-]{20}|\baccess_token\$\w+\$\w{16}/,
  'messaging-token':
    /\bxox[abeoprs]-[\w-]{10}|\bxapp-\d-[\w-]{10}|\bSG\.[\w-]{16,}\.[\w-]{16}|\b\d{8,10}:[\w-]{35}(?![\w-])|\bkey-[0-9a-f]{32}\b|\bhooks\.slack\.com\/services\/T\w+\/B\w+\/\w{16}|\bdiscord(app)?\.com\/api\/webhooks\/\d+\/[\w-]{40}|\b[MNO][\w-]{23,25}\.[\w-]{6}\.[\w-]{27}/,
  'model-key': /\bsk-[\w-]{20}|\bhf_[A-Za-z0-9]{30}|\bgsk_[A-Za-z0-9]{40}|\br8_[A-Za-z0-9]{35}|\bpplx-\w{40}/,
  'package-token': /\bnpm_[A-Za-z0-9]{36}|\bpypi-[\w-]{40}|\brubygems_[0-9a-f]{40}|\bdckr_pat_[\w-]{20}/,
  'signed-token': /\beyJ[\w-]{10,}\.eyJ[\w-]{10}/,
  'private-key': /-----BEGIN [A-Z ]*PRIVATE KEY/,
};

/** An address that carries a password. A name alone is the usual form of some: as long as this, it is a key. */
const addresses = /\bhttps?:\/\/([^/\s:@]{20,})@|:\/\/[^/\s:@]*:([^/\s@]+)@/g;

/** A name that says what it holds, then what it is given: between quotes, or alone up to the next sign. */
const named =
  /(?<![\w.-])([\w.-]{0,60}?(?:passw(?:or)?d|passphrase|pwd|secret|token|credentials|(?:api|access|private|auth|encryption)[_-]?key))([\w-]{0,40})["'`]?\s*(?:=>|:=|[=:])\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`|([^\s"'`,;]+))/gi;
/** What such a name goes on with when it speaks of the secret, and does not hold it. */
const about =
  /^(s$|[_-]?(url|uri|type|name|path|file|dir|field|label|length|size|min|max|count|limit|budget|usage|ttl|expir|lifetime|endpoint|placeholder|hint|error|message|help|title|text|input|class|color|id$|regex|pattern|policy|rule|reset|strength|header|prefix|suffix|provider|manager|storage|service|version|format|ref))/i;
/** A text that stands where a secret will be, or a rule that checks one. */
const examples =
  /change[-_ ]?(me|it|this)|example|sample|placeholder|dummy|fake|redacted|xxx|\.{3}|\u2026|\*{3}|^(my|your|some|the)[-_ ]|\b(required|nullable|min:\d|max:\d)/i;

/** Whether a value is written in the place of a secret, and is not one: a variable, a call, an example, words. */
function isInnocent(value: string, isAlone: boolean, isPassword = false): boolean {
  if (value.length < 8 || /[^\x21-\x7e]/.test(value)) return true;
  if (/^[$%@!#^:~]?[({<[]|^[$^#:]|^%|[{}<>()[\]]|^(\.{0,2}|~)\/|^https?:|^!\w+$/.test(value)) return true;
  if (examples.test(value) || /^(.)\1+$/.test(value)) return true;
  // Words, and versions: `reset-password`, `auth.token.v2`, `1.20.3`.
  if (/^[a-z]+([._:/-]([a-z]+|v?\d{1,3}))*$/i.test(value) || /^[\d.]+$/.test(value))
    return !(isPassword && /^\d{8,}$/.test(value));
  if (!isAlone) return !(/[a-z]/i.test(value) && /[\d!@#$%^&*+=?~|]/.test(value));
  // Without quotes, it can be the name of something else in the code.
  if (/^[A-Za-z_]\w*(\??\.\w+)+$/.test(value)) return true;
  return (value.replace(/sha\d+|base\d+|utf\d+|md5/gi, '').match(/\d/g)?.length ?? 0) < 3;
}

/** The rules that see something in a line. They can be wrong, and say nothing of what they do not know. */
function rulesOf(line: string): SecretRule[] {
  const found = (Object.entries(forms) as [SecretRule, RegExp][]).flatMap(([rule, form]) =>
    form.test(line) ? [rule] : [],
  );
  const carried = [...line.matchAll(addresses)].map(([, alone, password]) => alone ?? password ?? '');
  // Any word can be a password there: only a variable and an example are not one.
  if (carried.some((one) => !/^[$%]|[{}<>()]/.test(one) && !examples.test(one)))
    found.push('password-in-address');
  const isNamed = [...line.matchAll(named)].some(([, name = '', more = '', one, other, last, alone]) => {
    const value = one ?? other ?? last ?? alone ?? '';
    return !about.test(more) && !isInnocent(value, alone !== undefined, /pass|pwd/i.test(name));
  });
  return isNamed ? [...found, 'named-secret'] : found;
}

/** Where a text holds something that looks like a key or a password: the line and the rule, and never what is there. */
export const secretsIn = (text: string): { line: number; rule: SecretRule }[] =>
  text.split(/\r?\n/).flatMap((line, i) => rulesOf(line).map((rule) => ({ line: i + 1, rule })));

/** Whether a text holds something that looks like a key. It can be wrong, and says nothing of what it does not know. */
export const looksSecret = (text: string): boolean => secretsIn(text).length > 0;

const keepsKeys = [
  /^\.env(\..+)?$|\.env$|^\.envrc$/,
  /\.(pem|key|p12|pfx|jks|keystore|kdbx?|ppk|tfstate|tfstate\.backup|tfvars)$|^id_(rsa|dsa|ecdsa|ed25519)/,
  /^[._](npmrc|netrc|pypirc|pgpass|git-credentials|htpasswd|my\.cnf|terraformrc|vault-token)$/,
  /^\.?credentials(\.[a-z]+)?$|^(auth|service[-_]account.*|client[-_]secrets?.*)\.json$|^secrets?\.[a-z]+$/,
  /^(kubeconfig|htpasswd)$|\.kubeconfig$|^wp-config\.php$/,
];

/** Whether a file is one that keeps keys, by its name. One that shows the form of another keeps none. */
export function isSecretFile(path: string): boolean {
  // Windows reads the same file with a dot or a space more at its end.
  const parts = path
    .toLowerCase()
    .split(/[\\/]/)
    .map((one) => one.replace(/(?<=[^.])[. ]+$/, ''));
  if (parts.some((one) => /^\.(ssh|gnupg|aws|azure|kube|docker|envs)$/.test(one))) return true;
  const name = parts.at(-1) ?? '';
  if (parts.at(-2) === 'gh' && name === 'hosts.yml') return true;
  return !/\.(example|sample|template|dist)$/.test(name) && keepsKeys.some((form) => form.test(name));
}

/** The ones that are never in a commit. What can be there without a key in it, like `.npmrc`, is read line by line. */
const neverThere = [
  /^\.env(\..+)?$|\.env$|^\.envrc$/,
  /\.(pem|key|p12|pfx|jks|keystore|kdbx?|ppk|tfstate|tfstate\.backup)$|^id_(rsa|dsa|ecdsa|ed25519)$/,
  /^[._](netrc|pgpass|git-credentials|htpasswd|vault-token)$|^htpasswd$|^kubeconfig$|\.kubeconfig$/,
  /^(\.?credentials|service[-_]account.*|client[-_]secrets?.*|secrets?)\.(json|ya?ml|toml|ini|txt|properties)$/,
];

/** Whether a file is one that no commit holds, by its name. */
export function isNeverThere(path: string): boolean {
  const parts = path.toLowerCase().split('/');
  if (parts.some((one) => /^\.(ssh|gnupg|aws)$/.test(one))) return true;
  const name = parts.at(-1) ?? '';
  return !/\.(example|sample|template|dist)$/.test(name) && neverThere.some((form) => form.test(name));
}
