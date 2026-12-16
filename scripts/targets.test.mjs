import { describe, expect, it } from 'vitest';

import {
  TARGETS,
  archiveName,
  archiveStem,
  assetUrl,
  binaryName,
  hostTarget,
  parseSha256,
} from './targets.mjs';

describe('targets', () => {
  it('covers the eight VS Code targets of the server release table', () => {
    expect(Object.keys(TARGETS).sort()).toEqual([
      'alpine-arm64',
      'alpine-x64',
      'darwin-arm64',
      'darwin-x64',
      'linux-arm64',
      'linux-x64',
      'win32-arm64',
      'win32-x64',
    ]);
  });

  it('marks only win32-arm64 optional', () => {
    const optional = Object.entries(TARGETS).filter(([, t]) => t.optional);
    expect(optional.map(([name]) => name)).toEqual(['win32-arm64']);
  });

  it('shares one musl archive between linux and alpine', () => {
    expect(archiveName('0.1.0', 'alpine-arm64')).toBe(archiveName('0.1.0', 'linux-arm64'));
  });

  it('names archives after version and Rust target', () => {
    expect(archiveName('0.1.0-rc.2', 'linux-x64')).toBe(
      'nginx-conf-0.1.0-rc.2-x86_64-unknown-linux-musl.tar.gz',
    );
    expect(archiveName('0.1.0', 'win32-x64')).toBe('nginx-conf-0.1.0-x86_64-pc-windows-msvc.zip');
    expect(archiveStem('0.1.0', 'darwin-arm64')).toBe('nginx-conf-0.1.0-aarch64-apple-darwin');
  });

  it('rejects an unknown target', () => {
    expect(() => archiveName('0.1.0', 'sunos-x64')).toThrow(/unknown target sunos-x64/);
  });

  it('adds .exe on Windows only', () => {
    expect(binaryName('win32-arm64')).toBe('nginx-conf.exe');
    expect(binaryName('darwin-x64')).toBe('nginx-conf');
  });

  it('downloads from the tag with a v', () => {
    expect(assetUrl('0.1.0-rc.2', 'nginx-conf-lang.toml.schema.json')).toBe(
      'https://github.com/tadams42/nginx-conf-lang/releases/download/v0.1.0-rc.2/nginx-conf-lang.toml.schema.json',
    );
  });

  it('reads sha256sum output', () => {
    const digest = 'ab'.repeat(32);
    expect(parseSha256(`${digest}  nginx-conf.tar.gz\n`)).toBe(digest);
    expect(parseSha256(digest.toUpperCase())).toBe(digest);
    expect(() => parseSha256('<html>Not Found</html>')).toThrow(/not a SHA-256/);
  });

  it('maps the host to a target', () => {
    expect(hostTarget('linux', 'x64', false)).toBe('linux-x64');
    expect(hostTarget('linux', 'arm64', true)).toBe('alpine-arm64');
    expect(hostTarget('darwin', 'arm64', false)).toBe('darwin-arm64');
    expect(hostTarget('win32', 'x64', false)).toBe('win32-x64');
    expect(() => hostTarget('freebsd', 'x64', false)).toThrow(/unknown target/);
  });
});
