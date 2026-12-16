import { describe, expect, it } from 'vitest';

import { fileName, render, type StatusParams } from './status';

const site = 'file:///srv/site/conf.d/site.conf';
const root = 'file:///srv/site/nginx.conf';
const toml = 'file:///srv/site/.nginx-conf-lang.toml';

function status(overrides: Partial<StatusParams> = {}): StatusParams {
  return {
    uri: site,
    settings: { file: null, health: 'ok' },
    roots: [root],
    context: { source: 'include', contexts: ['http'] },
    ...overrides,
  };
}

describe('fileName', () => {
  it('decodes the last segment', () => {
    expect(fileName('file:///c%3A/nginx/my%20site.conf')).toBe('my site.conf');
  });
});

describe('render', () => {
  it('shows the root and the context of an included file, and opens the root', () => {
    const view = render(status());
    expect(view.text).toBe('nginx: nginx.conf › http');
    expect(view.severity).toBe('ok');
    expect(view.click).toEqual({ kind: 'open', uri: root });
    expect(view.tooltip).toContain('Click to open the root.');
  });

  it('counts further roots and joins contexts', () => {
    const view = render(
      status({
        roots: [root, 'file:///srv/other/nginx.conf'],
        context: { source: 'include', contexts: ['server', 'location'] },
      }),
    );
    expect(view.text).toBe('nginx: nginx.conf +1 › server | location');
  });

  it('opens nothing for a root itself', () => {
    const view = render(status({ uri: root, context: { source: 'root', contexts: ['main'] } }));
    expect(view.text).toBe('nginx: nginx.conf › main');
    expect(view.click).toBeUndefined();
  });

  it('names a table block', () => {
    const view = render(status({ context: { source: 'include', contexts: [], table: 'map' } }));
    expect(view.text).toBe('nginx: nginx.conf › map entries');
  });

  it('warns about an orphan whose context is a guess', () => {
    expect(
      render(status({ roots: [], context: { source: 'inferred', contexts: ['server'] } })).text,
    ).toBe('$(warning) nginx: no root › server');
    expect(render(status({ roots: [], context: { source: 'unknown', contexts: [] } })).text).toBe(
      '$(warning) nginx: no root › any context',
    );
  });

  it("doesn't warn about an orphan that declares its context", () => {
    const view = render(status({ roots: [], context: { source: 'pragma', contexts: ['http'] } }));
    expect(view.text).toBe('nginx: no root › http');
    expect(view.click).toBeUndefined();
  });

  it('offers another language for a foreign file', () => {
    const view = render(status({ roots: [], context: { source: 'foreign', contexts: [] } }));
    expect(view.text).toBe('$(circle-slash) not nginx configuration');
    expect(view.click).toEqual({ kind: 'changeLanguage' });
  });

  it('shows a broken settings file and opens it', () => {
    const view = render(
      status({ settings: { file: toml, health: 'error', message: 'invalid type' } }),
    );
    expect(view.text).toBe('$(error) nginx: nginx.conf › http');
    expect(view.severity).toBe('error');
    expect(view.click).toEqual({ kind: 'open', uri: toml });
    expect(view.tooltip).toContain('invalid type');
  });

  it('ignores the settings health of a foreign file', () => {
    const view = render(
      status({
        roots: [],
        settings: { file: toml, health: 'warning', message: 'unknown key' },
        context: { source: 'foreign', contexts: [] },
      }),
    );
    expect(view.text).toBe('$(circle-slash) not nginx configuration');
    expect(view.severity).toBe('ok');
    expect(view.click).toEqual({ kind: 'changeLanguage' });
  });

  it('shows one icon for an orphan with a settings warning', () => {
    const view = render(
      status({
        roots: [],
        settings: { file: toml, health: 'warning', message: 'unknown key' },
        context: { source: 'inferred', contexts: ['server'] },
      }),
    );
    expect(view.text).toBe('$(warning) nginx: no root › server');
  });
});
