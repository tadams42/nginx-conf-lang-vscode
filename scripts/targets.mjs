// The server release assets each VS Code target bundles. Pure functions, tested in
// targets.test.mjs; fetch-server.mjs and package.mjs do the downloading and packaging.
//
// The table is the one in nginx-conf-lang's docs/design/vscode-integration.md ("Shipping the
// binary"). The asset names follow its D52: nginx-conf-<version>-<rust target>, .zip on Windows.

/** @typedef {{ rust: string, optional?: boolean }} Target */

export const REPOSITORY = 'tadams42/nginx-conf-lang';

/** VS Code target → Rust target of the archive it bundles. @type {Record<string, Target>} */
export const TARGETS = {
  'linux-x64': { rust: 'x86_64-unknown-linux-musl' },
  'linux-arm64': { rust: 'aarch64-unknown-linux-musl' },
  'alpine-x64': { rust: 'x86_64-unknown-linux-musl' },
  'alpine-arm64': { rust: 'aarch64-unknown-linux-musl' },
  'darwin-x64': { rust: 'x86_64-apple-darwin' },
  'darwin-arm64': { rust: 'aarch64-apple-darwin' },
  'win32-x64': { rust: 'x86_64-pc-windows-msvc' },
  // A release may leave it out (A82), and then the extension has no VSIX for it.
  'win32-arm64': { rust: 'aarch64-pc-windows-msvc', optional: true },
};

/** Files of the archive that go into the VSIX, next to the binary. */
export const NOTICE_FILES = ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_CRATES.md'];

/** The settings schemas, JSON then TOML, each a release asset of its own. */
export const SCHEMA_ASSETS = ['nginx-conf-lang.schema.json', 'nginx-conf-lang.toml.schema.json'];

/**
 * @param {string} target VS Code target
 * @returns {Target}
 */
export function target(target) {
  const found = TARGETS[target];
  if (!found) {
    throw new Error(`unknown target ${target}; known: ${Object.keys(TARGETS).join(', ')}`);
  }
  return found;
}

/** @param {string} target */
export function isWindows(target) {
  return target.startsWith('win32-');
}

/** @param {string} target */
export function binaryName(target) {
  return isWindows(target) ? 'nginx-conf.exe' : 'nginx-conf';
}

/**
 * The archive's name, which is also the name of the one directory inside it.
 *
 * @param {string} version server version, without the `v`
 * @param {string} vscodeTarget
 */
export function archiveStem(version, vscodeTarget) {
  return `nginx-conf-${version}-${target(vscodeTarget).rust}`;
}

/**
 * @param {string} version
 * @param {string} vscodeTarget
 */
export function archiveName(version, vscodeTarget) {
  const extension = isWindows(vscodeTarget) ? 'zip' : 'tar.gz';
  return `${archiveStem(version, vscodeTarget)}.${extension}`;
}

/**
 * @param {string} version
 * @param {string} asset
 */
export function assetUrl(version, asset) {
  return `https://github.com/${REPOSITORY}/releases/download/v${version}/${asset}`;
}

/**
 * The checksum in a `.sha256` asset, which is `sha256sum` output.
 *
 * @param {string} text
 */
export function parseSha256(text) {
  const digest = text.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  if (!/^[0-9a-f]{64}$/.test(digest)) {
    throw new Error(`not a SHA-256 checksum: ${JSON.stringify(text.slice(0, 80))}`);
  }
  return digest;
}

/**
 * The VS Code target of the machine running this script, for a development build.
 *
 * @param {string} platform `process.platform`
 * @param {string} arch `process.arch`
 * @param {boolean} alpine whether the machine runs Alpine (musl)
 */
export function hostTarget(platform, arch, alpine) {
  const os = platform === 'linux' && alpine ? 'alpine' : platform;
  const name = `${os}-${arch}`;
  target(name);
  return name;
}
