// Makes the packages of this system from the built app: `node tools/dist.ts`, or `--dir` for the app alone, unpacked. With
// `--tried`, it is the one that the tests of the packages drive, which the app of a person refuses: it goes to nobody.
// Only what the app needs goes in: it is gathered in out/dist first, and electron-builder packs that.
import { cp, glob, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Configuration, build as pack } from 'electron-builder';
import { build } from 'esbuild';
import { gather, gatherPlugin } from './plugin-files.ts';
import { forgetEmpty } from './signing.ts';
import { word } from './word.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const staged = join(root, 'out', 'dist');
const [app, resources] = [join(staged, 'app'), join(staged, 'resources')];
const from = join(root, 'packages');
const modules = join(root, 'node_modules');
const isTried = process.argv.includes('--tried');

const read = async (file: string) => JSON.parse(await readFile(join(root, file), 'utf8'));

/** The app itself: one program, its interface, and the one module that is not JavaScript. */
async function stageApp(): Promise<void> {
  const { version, description, homepage, license } = await read('package.json');
  const { productName, dependencies } = await read('packages/app/package.json');
  await build({
    entryPoints: [join(from, 'app/dist/electron/main.js')],
    outfile: join(app, 'dist/electron/main.js'),
    bundle: true,
    platform: 'node',
    target: 'node24',
    format: 'esm',
    external: ['electron', 'node-pty'],
    banner: {
      js: `// ${word}\nimport { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);`,
    },
    legalComments: 'linked',
    logLevel: 'warning',
  });
  await gather(join(from, 'app/dist'), ['electron/preload.cjs', 'ui'], join(app, 'dist'));
  await gather(
    join(modules, 'node-pty'),
    ['package.json', 'LICENSE', 'lib/**/!(*.test).js', 'prebuilds', 'build/Release/*.node'],
    join(app, 'node_modules/node-pty'),
  );
  const [name, main] = ['dummy-proof', 'dist/electron/main.js'];
  const needed = { 'node-pty': dependencies['node-pty'] };
  const about = { name, productName, version, description, homepage, license, type: 'module', main };
  const sheet = { ...about, ...(isTried ? { isTried } : {}) };
  await writeFile(join(app, 'package.json'), JSON.stringify({ ...sheet, dependencies: needed }, null, 2));
  // Its own sheet asks for a module that only its compilation needs.
  const pty = join(app, 'node_modules/node-pty/package.json');
  const { dependencies: _, scripts: __, ...rest } = JSON.parse(await readFile(pty, 'utf8'));
  await writeFile(pty, JSON.stringify(rest, null, 2));
}

/** What the agent reads: files like any others, out of the archive of the app. */
async function stageResources(): Promise<void> {
  await gatherPlugin(join(from, 'plugin'), join(resources, 'plugin'));
  await gather(
    join(from, 'pack-core'),
    ['*.yaml', 'README.md', 'documents', 'gates', 'kit', 'licenses', 'stages'],
    join(resources, 'pack-core'),
  );
  // The other packs, beside it: the engine looks for them there.
  await gather(
    join(from, 'pack-web-typescript'),
    ['*.yaml', 'README.md', 'kit'],
    join(resources, 'pack-web-typescript'),
  );
  await gather(root, ['LICENSE.md', 'AGENTS.md'], resources);
}

/** The licenses of the others, in one folder. electron-builder adds the ones of Electron and of Chromium itself. */
async function stageLicenses(): Promise<void> {
  const licenses = join(resources, 'licenses');
  await mkdir(licenses, { recursive: true });
  for (const name of ['yaml', 'node-pty', 'node-addon-api']) {
    for await (const file of glob('LICENSE*', { cwd: join(modules, name) }))
      await cp(join(modules, name, file), join(licenses, `${name}.txt`));
  }
  await cp(join(modules, 'node-pty/deps/winpty/LICENSE'), join(licenses, 'winpty.txt'));
  // Its module does not come with this one.
  await cp(join(root, 'tools/windows/windows-terminal.txt'), join(licenses, 'windows-terminal.txt'));
  await cp(join(from, 'app/dist/ui/3rdpartylicenses.txt'), join(licenses, 'interface.txt'));
  for await (const file of glob('packages/app/dist/ui/licenses/*', { cwd: root }))
    await cp(join(root, file), join(licenses, `font-${basename(file)}`));
}

forgetEmpty(process.env);
/** A certificate is only ever in the environment. Without one, the packages are made all the same, not signed. */
const isSigned = Boolean(process.env.CSC_LINK) && !isTried;

async function configuration(): Promise<Configuration> {
  const { devDependencies } = await read('packages/app/package.json');
  return {
    appId: 'io.github.jul6art.dummy-proof',
    productName: 'Dummy-Proof',
    electronVersion: devDependencies.electron,
    directories: {
      app,
      output: isTried ? join(root, 'out/tried') : join(root, 'release'),
      buildResources: join(root, 'assets/brand/app'),
    },
    files: [
      '**/*',
      '!node_modules/node-pty/prebuilds',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: read by electron-builder, for each package.
      'node_modules/node-pty/prebuilds/${platform}-${arch}/**',
      '!**/*.pdb',
    ],
    extraResources: [{ from: resources, to: '.' }],
    // No version in it: a page leads to the last one by a name that never changes. See tools/release.ts.
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the same.
    artifactName: '${productName}-${os}-${arch}.${ext}',
    // Its module is made for every version of Node and of Electron.
    npmRebuild: false,
    // Nothing is sent by this program, and the app looks for no update.
    publish: null,
    electronLanguages: ['en', 'en-US', 'fr'],
    electronFuses: {
      // The hooks and the server of the plugin run with the app: see packages/plugin/launcher/run.
      runAsNode: true,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true,
      grantFileProtocolExtraPrivileges: false,
    },
    mac: {
      category: 'public.app-category.developer-tools',
      icon: join(root, 'assets/brand/app/icon.icns'),
      target: ['dmg', 'zip'].map((target) => ({ target, arch: ['arm64', 'x64'] })) as never,
      // A processor of Apple runs nothing without a signature: this one says nobody's name.
      ...(isSigned ? { hardenedRuntime: true } : { identity: '-', hardenedRuntime: false }),
    },
    dmg: { writeUpdateInfo: false },
    win: {
      icon: join(root, 'assets/brand/app/icon.ico'),
      target: [{ target: 'nsis', arch: ['x64'] }],
    },
    nsis: {
      oneClick: false,
      allowToChangeInstallationDirectory: true,
      // Asked to the person instead.
      deleteAppDataOnUninstall: false,
      // The ones that its question is written in.
      installerLanguages: ['en_US', 'fr_FR'],
      differentialPackage: false,
      // For an update that the app would make by itself.
      packElevateHelper: false,
      include: join(root, 'tools/windows/uninstall.nsh'),
    },
    // The usual one starts nothing where the system has no FUSE 2, like Ubuntu since 24.04.
    toolsets: { appimage: '1.0.3' },
    linux: {
      icon: join(root, 'assets/brand/app/icons'),
      category: 'Development',
      maintainer: 'jul6art <jul6art@users.noreply.github.com>',
      // The one of its window: the system puts them under the same icon.
      desktop: { entry: { StartupWMClass: 'dummy-proof' } },
      target: ['AppImage', 'deb'].map((target) => ({ target, arch: ['x64'] })) as never,
    },
  };
}

await rm(staged, { recursive: true, force: true });
await Promise.all([stageApp(), stageResources(), stageLicenses()]);
const config = await configuration();
// The app of this computer alone, to try it before it is packed. The one of Windows is made for one processor, that the
// others can do.
const isAlone = isTried || process.argv.includes('--dir');
const alone = { dir: true, ...(process.platform === 'win32' ? { x64: true } : {}) };
await pack({ config, projectDir: root, publish: 'never', ...(isAlone ? alone : {}) });
