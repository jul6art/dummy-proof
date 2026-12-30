// biome-ignore-all lint/suspicious/noTemplateCurlyInString: it is how a variable is written where these lines come from.
import { isNeverThere, type SecretRule, secretsIn } from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';

/** Made here, and given by nobody. Written in pieces: a tool that looks for keys would find these ones too. */
const run = (length: number, from = 'aB3dE5fG7hJ9kL2m') => from.repeat(8).slice(0, length);
const hex = (length: number) => run(length, '0a1b2c3d4e5f6789');
const upper = (length: number) => run(length, 'A1B2C3D4E5F6G7H8');

const secrets: [SecretRule, string][] = [
  ['code-host-token', `token = "ghp_${run(36)}"`],
  ['code-host-token', `git clone https://x:github_pat_${run(60)}@github.com/a/b`],
  ['code-host-token', `GITLAB=glpat-${run(20)}`],
  ['code-host-token', `gldt-${run(20)}`],
  ['code-host-token', `ATATT3x${run(60)}`],
  ['cloud-key', `lin_api_${run(40)}`],
  ['cloud-key', `secret_${run(43)}`],
  ['cloud-key', `aws_id = AKIA${upper(16)}`],
  ['cloud-key', `const maps = 'AIza${run(35)}';`],
  ['cloud-key', `dop_v1_${hex(64)}`],
  ['cloud-key', `DefaultEndpointsProtocol=https;AccountKey=${run(86)}==`],
  ['payment-key', `stripe.setKey("sk_live_${run(24)}")`],
  ['payment-key', `rk_test_${run(24)}`],
  ['payment-key', `shpat_${hex(32)}`],
  ['payment-key', `endpoint: whsec_${run(32)}`],
  ['messaging-token', `xoxb-${hex(12)}-${run(24)}`],
  ['messaging-token', `SG.${run(22)}.${run(43)}`],
  ['messaging-token', `bot = 123456789:${run(35)}`],
  ['messaging-token', `https://hooks.slack.com/services/T${upper(8)}/B${upper(8)}/${run(24)}`],
  ['model-key', `sk-proj-${run(48)}`],
  ['model-key', `x-api-key: sk-ant-api03-${run(40)}`],
  ['model-key', `hf_${run(34)}`],
  ['package-token', `//registry.npmjs.org/:_authToken=npm_${run(36)}`],
  ['package-token', `pypi-${run(60)}`],
  ['signed-token', `eyJ${run(20)}.eyJ${run(40)}.${run(43)}`],
  ['private-key', '-----BEGIN PRIVATE KEY-----'],
  ['private-key', '-----BEGIN OPENSSH PRIVATE KEY-----'],
  ['password-in-address', 'postgres://app:hunter2@db.internal:5432/app'],
  ['password-in-address', `https://${hex(40)}@git.internal/a.git`],
  ['named-secret', 'DB_PASSWORD=Tr0ub4dor39'],
  ['named-secret', "'password' => 'correct#horse'"],
  ['named-secret', `"clientSecret": "${run(32)}"`],
  ['named-secret', `api_key: ${hex(32)}`],
  ['named-secret', `private static final String ACCESS_KEY = "${run(20)}";`],
  ['password-in-address', 'mysql://root:hunter2@127.0.0.1/app'],
  ['password-in-address', 'mysql://root:correcthorse@db.example.org/app'],
  ['named-secret', 'password: 20260114'],
  ['named-secret', "define( 'DB_PASSWORD', 'Tr0ub4dor39' );"],
  ['named-secret', `define('AUTH_SALT', '${run(24)}!');`],
  ['named-secret', `-H "Authorization: Basic ${run(24)}=="`],
  ['named-secret', `'Authorization' => 'Bearer ${run(30)}',`],
  ['named-secret', `headers.set('Authorization', 'Bearer ${run(30)}')`],
];

const innocents = [
  'password = ""',
  "password: ''",
  'token: ${TOKEN}',
  'token: ${{ secrets.DEPLOY_TOKEN }}',
  'API_KEY="$API_KEY"',
  "'%env(APP_PASSWORD)%'",
  "password: '%env(APP_PASSWORD)%'",
  'const token = process.env.API_TOKEN2;',
  'password = os.environ["DB_PASSWORD2"]',
  'const token = await createToken(user.id, 3600);',
  'password: string;',
  'token?: Base64String;',
  "secret: 'change-me-in-production-1'",
  'API_KEY=your-api-key-1234',
  'password: "<the password of your database 1>"',
  'STRIPE_KEY=sk_test_...',
  '"password": "Mot de passe",',
  '"forgotPassword": "Réinitialiser2"',
  "password: 'auth.password.v2'",
  "'password' => 'required|min:8',",
  'passwordMinLength: 12345678',
  "tokenUrl: 'https://example.org/oauth2/token'",
  'max_tokens: 200000000',
  '--token-color: #1a2b3c4d;',
  '"jsonwebtoken": "^9.0.2",',
  '"csrf-token-lib": "10.20.3000",',
  `Merged in ${hex(40)}.`,
  `"integrity": "sha512-${run(80)}=="`,
  'DATABASE_URL="postgres://app:${DB_PASSWORD}@db:5432/app"',
  'if (password === confirmation2) return;',
  'The password has at least 12 characters, and one number.',
  'postgres://app:!ChangeMe!@127.0.0.1:5432/app',
  `dsn: 'https://${hex(32)}@o123.ingest.sentry.io/456'`,
  'postgres://user:password@localhost:5432/app',
  'postgres://user:password@host:port/database',
  'mysql://root:root@127.0.0.1/app',
  'postgres://app:app@database:5432/app',
  "password: 'test1234'",
  'APP_SECRET: test-secret-for-ci-1234',
  'Authorization: Bearer ${TOKEN}',
  'Authorization: Bearer <your-token-goes-here>',
  "headers.set('Authorization', `Bearer ${token}`)",
  "define( 'DB_PASSWORD', 'password_here' );",
  "define('AUTH_KEY', getenv('AUTH_KEY1'));",
];

describe('what looks like a key', () => {
  it.each(secrets)('is seen: %s, %#', (rule, line) => {
    expect(secretsIn(`one\n${line}\nthree`)).toContainEqual({ line: 2, rule });
  });

  it('is of six families at least, and thirty of them are tried', () => {
    expect(secrets.length).toBeGreaterThanOrEqual(30);
    expect(new Set(secrets.map(([rule]) => rule)).size).toBeGreaterThanOrEqual(6);
    expect(innocents.length).toBeGreaterThanOrEqual(30);
  });

  it.each(innocents)('is not this: %s', (line) => {
    expect(secretsIn(line)).toEqual([]);
  });

  it('is found in a time that does not grow with what is written to slow it down', () => {
    const start = performance.now();
    for (const one of [
      'token',
      'a.',
      'eyJ',
      '://a:',
      'password=',
      '-----BEGIN ',
      '"',
      'define("',
      'https://a@',
      'Authorization: ',
    ])
      secretsIn(one.repeat(200_000 / one.length));
    // Read again from each place of the text, it would take minutes.
    expect(performance.now() - start).toBeLessThan(10_000);
  });
});

describe('a file that no commit holds', () => {
  it.each([
    '.env',
    'apps/web/.env.local',
    'prod.env',
    'certs/server.key',
    'a.pem',
    'id_ed25519',
    '.aws/config',
  ])('is known by its name: %s', (path) => expect(isNeverThere(path)).toBe(true));
  it.each([
    '.env.example',
    '.env.dist',
    'src/env.ts',
    'id_ed25519.pub',
    '.npmrc',
    'src/secrets.ts',
    '.docker/a',
  ])('is not this one: %s', (path) => expect(isNeverThere(path)).toBe(false));
});
