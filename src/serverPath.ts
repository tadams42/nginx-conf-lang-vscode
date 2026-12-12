import * as path from 'node:path';

/** Where the binary comes from, for the log and for error messages. */
export type ServerSource = 'setting' | 'bundled';

export interface ServerBinary {
  path: string;
  source: ServerSource;
}

/**
 * The `nginx-conf` binary to start: `server.path` when set, else the one bundled in the VSIX's
 * `server/` directory.
 *
 * @param setting the `nginx-conf-lang.server.path` value
 * @param extensionPath the extension's install directory
 * @param platform `process.platform`
 * @param home the home directory, for a leading `~`
 */
export function resolveServer(
  setting: string | null | undefined,
  extensionPath: string,
  platform: NodeJS.Platform,
  home: string,
): ServerBinary {
  const configured = setting?.trim();
  if (configured) {
    return { path: expandHome(configured, home), source: 'setting' };
  }
  const binary = platform === 'win32' ? 'nginx-conf.exe' : 'nginx-conf';
  return { path: path.join(extensionPath, 'server', binary), source: 'bundled' };
}

function expandHome(value: string, home: string): string {
  if (value === '~') {
    return home;
  }
  if (value.startsWith('~/') || value.startsWith('~\\')) {
    return path.join(home, value.slice(2));
  }
  return value;
}

/** The server's environment: the extension host's, with `server.extraEnv` laid over it. */
export function serverEnv(
  base: NodeJS.ProcessEnv,
  extra: Record<string, unknown> | null | undefined,
): NodeJS.ProcessEnv {
  const env = { ...base };
  for (const [key, value] of Object.entries(extra ?? {})) {
    if (value === null || value === undefined) {
      delete env[key];
    } else {
      env[key] = String(value);
    }
  }
  return env;
}
