import { describe, expect, it } from 'vitest';

import { competitors, notice } from './competitors';

const self = 'tadams42.nginx-conf-lang';

function extension(id: string, packageJSON: unknown) {
  return { id, packageJSON };
}

describe('competitors', () => {
  it('finds an uppercase NGINX language and a second lowercase one', () => {
    const found = competitors(
      [
        extension(self, { contributes: { languages: [{ id: 'nginx' }] } }),
        extension('shanoor.vscode-nginx', {
          displayName: 'NGINX Configuration',
          contributes: { languages: [{ id: 'NGINX' }] },
        }),
        extension('someone.nginx', { contributes: { languages: [{ id: 'nginx' }] } }),
        extension('vscode.lua', { contributes: { languages: [{ id: 'lua' }] } }),
      ],
      self,
    );
    expect(found).toEqual([
      { id: 'shanoor.vscode-nginx', name: 'NGINX Configuration', language: 'NGINX' },
      { id: 'someone.nginx', name: 'someone.nginx', language: 'nginx' },
    ]);
  });

  it('ignores manifests without languages, or with odd ones', () => {
    expect(
      competitors(
        [
          extension('a.b', undefined),
          extension('c.d', { contributes: { languages: 'nginx' } }),
          extension('e.f', { contributes: { languages: [null, { id: 3 }] } }),
        ],
        self,
      ),
    ).toEqual([]);
  });
});

describe('notice', () => {
  it('is nothing without competitors', () => {
    expect(notice([])).toBeUndefined();
  });

  it('names each competitor', () => {
    const text = notice([
      { id: 'a.one', name: 'One', language: 'NGINX' },
      { id: 'b.two', name: 'Two', language: 'nginx' },
    ]);
    expect(text).toContain('"One" (a.one), "Two" (b.two) register their own');
    expect(text).toContain('Disable or uninstall them.');
  });
});
