import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

import { resolveServer, serverEnv } from './serverPath';

describe('resolveServer', () => {
  it('uses the bundled binary when the setting is unset or blank', () => {
    for (const setting of [undefined, null, '', '  ']) {
      expect(resolveServer(setting, '/ext', 'linux', '/home/u')).toEqual({
        path: path.join('/ext', 'server', 'nginx-conf'),
        source: 'bundled',
      });
    }
  });

  it('adds .exe on Windows', () => {
    expect(resolveServer(null, '/ext', 'win32', '/home/u').path).toBe(
      path.join('/ext', 'server', 'nginx-conf.exe'),
    );
  });

  it('takes the setting, with a leading ~ expanded', () => {
    expect(resolveServer('/opt/nginx-conf', '/ext', 'linux', '/home/u')).toEqual({
      path: '/opt/nginx-conf',
      source: 'setting',
    });
    expect(resolveServer('~/bin/nginx-conf', '/ext', 'linux', '/home/u').path).toBe(
      path.join('/home/u', 'bin/nginx-conf'),
    );
    expect(resolveServer('~other/x', '/ext', 'linux', '/home/u').path).toBe('~other/x');
  });
});

describe('serverEnv', () => {
  it('lays extraEnv over the base, null removing a variable', () => {
    const env = serverEnv(
      { PATH: '/bin', NGINX_CONF_LOG: 'info' },
      { NGINX_CONF_LOG: 'debug', DROP: null },
    );
    expect(env).toEqual({ PATH: '/bin', NGINX_CONF_LOG: 'debug' });
  });

  it('leaves the base alone without extraEnv', () => {
    const base = { PATH: '/bin' };
    expect(serverEnv(base, null)).toEqual(base);
    expect(serverEnv(base, null)).not.toBe(base);
  });
});
