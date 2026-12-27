// The app never touches the sign-in of the agent: it reads none of its files, and none of the variables that carry a key.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));

/**
 * The folder and the files of the agent, its variables, and the places where a system keeps its keys. A path made
 * piece by piece would pass: this is a guard for whoever writes the code, and `session.e2e.ts` looks at what comes out.
 */
const private_ = [
  /(?<!code)\.claude(?!-plugin)(?![\w-]*\.com)\b/i,
  /\bCLAUDE_(?!PLUGIN_ROOT\b|PLUGIN_DATA\b|PROJECT_DIR\b)\w+/,
  /\bANTHROPIC_\w+/,
  /\.config\W+claude\b/i,
  /\bAWS_(ACCESS|BEARER|SECRET|SESSION)_?\w*|\bGOOGLE_APPLICATION_CREDENTIALS\b/,
  /\.credentials\b|\bcredentials\.json\b/i,
  /\b(find-(generic|internet)-password|dump-keychain|secret-tool|cmdkey|safeStorage|keytar|libsecret)\b/i,
];
const touches = (text: string) => private_.some((pattern) => pattern.test(text));

/** They name the settings of the agent in a project, that it does not write. They read none, and none of the person. */
const rules = [
  'tools/agent-contract.ts',
  'packages/engine/src/rules.ts',
  'packages/engine/test/kit.test.ts',
  'packages/engine/test/rules.test.ts',
];
const named = /\.claude\\?\/(settings|commands)/gi;

/**
 * The app has a key of its own, that signs what the person does. It has the system keep it from here, and from nowhere
 * else: this opens only what the app itself has locked. The other one makes the key of the tests, with no real keychain.
 */
const vaults = ['packages/app/electron/vault.ts', 'e2e/keys.ts'];

it('would see the code read them', () => {
  for (const code of [
    "join(homedir(), '.claude', 'settings.json')",
    "readFile('~/.claude.json')",
    'process.env.ANTHROPIC_API_KEY',
    'env.CLAUDE_CODE_OAUTH_TOKEN',
    'env.CLAUDE_CONFIG_DIR',
    "execFile('security', ['find-generic-password'])",
    "execFile('security', ['dump-keychain'])",
    "execFile('secret-tool', ['lookup'])",
    "execFile('cmdkey', ['/list'])",
    "join(homedir(), '.config', 'claude', 'settings.json')",
    "join(folder, '.credentials')",
    'process.env.AWS_BEARER_TOKEN_BEDROCK',
    'process.env.AWS_SECRET_ACCESS_KEY',
    'process.env.GOOGLE_APPLICATION_CREDENTIALS',
    'safeStorage.decryptString(locked)',
  ]) {
    expect(touches(code), code).toBe(true);
  }
  for (const code of [
    'https://code.claude.com/docs/en/setup',
    '.claude-plugin/plugin.json',
    "'claude.exe'",
  ]) {
    expect(touches(code), code).toBe(false);
  }
});

it('reads no file and no variable of the sign-in of the agent, anywhere in the repository', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\0')
    .filter((file) => /\.(ts|cts|mts|js|cjs|mjs|json|ya?ml|sh|cmd|html)$|^e2e\/fake-agent\//.test(file))
    .filter((file) => file !== 'tools/test/agent-privacy.test.ts');
  expect(files).toContain('packages/app/electron/agent.ts');
  expect(files).toContain('packages/app/electron/sessions.ts');
  const found = files.flatMap((file) => {
    let text: string;
    try {
      text = readFileSync(join(root, file), 'utf8');
    } catch {
      // Deleted, and not committed yet.
      return [];
    }
    if (rules.includes(file)) text = text.replace(named, '');
    if (vaults.includes(file)) text = text.replaceAll('safeStorage', '');
    return text.split('\n').flatMap((line, i) => (touches(line) ? [`${file}:${i + 1}: ${line.trim()}`] : []));
  });
  expect(found).toEqual([]);
});
