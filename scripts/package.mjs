// Packages one VSIX per VS Code target, each with the pinned server release in server/.
//
//   node scripts/package.mjs              the machine's own target
//   node scripts/package.mjs linux-x64    the targets named
//   node scripts/package.mjs --all        every target in targets.mjs
//
// The files are written as nginx-conf-lang-<version>-<target>.vsix. An optional target whose
// archive is missing from the server release is skipped with a warning; any other failure stops.

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MissingAsset, fetchServer } from './fetch-server.mjs';
import { TARGETS, hostTarget, target as lookup } from './targets.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));

const args = process.argv.slice(2);
const targets = args.includes('--all')
  ? Object.keys(TARGETS)
  : args.length > 0
    ? args
    : [hostTarget(process.platform, process.arch, existsSync('/etc/alpine-release'))];

for (const target of targets) {
  try {
    await fetchServer(target);
  } catch (error) {
    if (error instanceof MissingAsset && lookup(target).optional) {
      console.warn(`skipped ${target}, optional and not in the server release: ${error.message}`);
      continue;
    }
    throw error;
  }
  const out = `${manifest.name}-${manifest.version}-${target}.vsix`;
  execFileSync(
    join(ROOT, 'node_modules', '.bin', 'vsce'),
    ['package', '--target', target, '--out', out],
    { cwd: ROOT, stdio: 'inherit' },
  );
}
