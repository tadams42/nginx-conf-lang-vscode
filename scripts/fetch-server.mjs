// Puts the pinned server release (`serverVersion` in package.json) for one VS Code target into
// server/: the binary, its licence and notice files, and the settings schemas.
//
//   node scripts/fetch-server.mjs            the machine's own target, for F5 and local VSIX
//   node scripts/fetch-server.mjs linux-x64  any target
//
// Downloads are cached in node_modules/.cache/nginx-conf/<version>/ and checked against the
// release's .sha256 files.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  NOTICE_FILES,
  SCHEMA_ASSETS,
  archiveName,
  archiveStem,
  assetUrl,
  binaryName,
  hostTarget,
  isWindows,
  parseSha256,
} from './targets.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const SERVER_DIR = join(ROOT, 'server');

/** The pinned server version. */
export async function serverVersion() {
  const manifest = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
  return /** @type {string} */ (manifest.serverVersion);
}

/** Thrown when the release has no such asset, so an optional target can be skipped. */
export class MissingAsset extends Error {}

/**
 * @param {string} url
 * @returns {Promise<Buffer>}
 */
async function download(url) {
  const response = await fetch(url);
  if (response.status === 404) {
    throw new MissingAsset(`not in the release: ${url}`);
  }
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${url}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

/**
 * The asset's bytes, from the cache or downloaded.
 *
 * @param {string} version
 * @param {string} asset
 */
async function cached(version, asset) {
  const dir = join(ROOT, 'node_modules', '.cache', 'nginx-conf', version);
  const path = join(dir, asset);
  if (existsSync(path)) {
    return readFile(path);
  }
  const bytes = await download(assetUrl(version, asset));
  await mkdir(dir, { recursive: true });
  await writeFile(path, bytes);
  return bytes;
}

/**
 * Replaces server/ with the files for `target`.
 *
 * @param {string} target VS Code target
 * @param {string} [version] defaults to the pinned one
 */
export async function fetchServer(target, version) {
  version ??= await serverVersion();
  const archive = archiveName(version, target);
  const bytes = await cached(version, archive);
  const expected = parseSha256((await cached(version, `${archive}.sha256`)).toString('utf8'));
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== expected) {
    throw new Error(`checksum mismatch for ${archive}: ${actual}, expected ${expected}`);
  }

  const scratch = await mkdtemp(join(tmpdir(), 'nginx-conf-'));
  try {
    const archivePath = join(scratch, archive);
    await writeFile(archivePath, bytes);
    if (isWindows(target)) {
      execFileSync('unzip', ['-q', archivePath, '-d', scratch]);
    } else {
      execFileSync('tar', ['-xzf', archivePath, '-C', scratch]);
    }
    const extracted = join(scratch, archiveStem(version, target));

    await rm(SERVER_DIR, { recursive: true, force: true });
    await mkdir(SERVER_DIR, { recursive: true });
    const binary = binaryName(target);
    for (const name of [binary, ...NOTICE_FILES]) {
      await copyFile(join(extracted, name), join(SERVER_DIR, name));
    }
    await chmod(join(SERVER_DIR, binary), 0o755);
    for (const schema of SCHEMA_ASSETS) {
      await writeFile(join(SERVER_DIR, schema), await cached(version, schema));
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
  console.log(`server/: nginx-conf ${version} for ${target}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target =
    process.argv[2] ??
    hostTarget(process.platform, process.arch, existsSync('/etc/alpine-release'));
  await fetchServer(target);
}
