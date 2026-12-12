import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';
import * as oniguruma from 'vscode-oniguruma';
import { INITIAL, Registry, parseRawGrammar, type IGrammar } from 'vscode-textmate';

const root = join(__dirname, '..');

/** Stands in for VS Code's Lua grammar, which also matches `{` and `}` one at a time. */
const luaStub = JSON.stringify({
  scopeName: 'source.lua',
  patterns: [
    { begin: '"', end: '"', name: 'string.quoted.double.lua' },
    { match: '--.*$', name: 'comment.line.double-dash.lua' },
    { match: '[{}]', name: 'punctuation.lua' },
    { match: '\\b(local|return)\\b', name: 'keyword.lua' },
  ],
});

let grammar: IGrammar;

beforeAll(async () => {
  const wasm = readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm'));
  await oniguruma.loadWASM(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
  const registry = new Registry({
    onigLib: Promise.resolve({
      createOnigScanner: (patterns) => new oniguruma.OnigScanner(patterns),
      createOnigString: (s) => new oniguruma.OnigString(s),
    }),
    loadGrammar: async (scope) => {
      if (scope === 'source.lua') {
        return parseRawGrammar(luaStub, 'lua.json');
      }
      if (scope === 'source.nginx') {
        const path = join(root, 'syntaxes', 'nginx.tmLanguage.json');
        return parseRawGrammar(readFileSync(path, 'utf8'), path);
      }
      return null;
    },
  });
  const loaded = await registry.loadGrammar('source.nginx');
  if (!loaded) {
    throw new Error('grammar not loaded');
  }
  grammar = loaded;
});

/** Each token's text with its innermost scope, line by line. */
function tokenize(text: string): [string, string][] {
  let state = INITIAL;
  const out: [string, string][] = [];
  for (const line of text.split('\n')) {
    const result = grammar.tokenizeLine(line, state);
    for (const token of result.tokens) {
      const value = line.slice(token.startIndex, token.endIndex);
      if (value.trim()) {
        out.push([value.trim(), token.scopes.join(' ')]);
      }
    }
    state = result.ruleStack;
  }
  return out;
}

/** The scopes of the first token equal to `value`. */
function scopeOf(text: string, value: string, nth = 0): string {
  const found = tokenize(text).filter(([v]) => v === value)[nth];
  if (!found) {
    throw new Error(`no token ${value} in ${JSON.stringify(tokenize(text))}`);
  }
  return found[1];
}

describe('nginx grammar', () => {
  it('scopes any word at statement start as a directive', () => {
    expect(scopeOf('worker_processes 1;', 'worker_processes')).toContain('keyword.other.directive');
    expect(scopeOf('server { listen 80; }', 'listen')).toContain('keyword.other.directive');
    expect(scopeOf('a 1; made_up_name 2;', 'made_up_name')).toContain('keyword.other.directive');
    expect(scopeOf('listen 80;', '80')).not.toContain('keyword.other.directive');
  });

  it('continues a directive over lines', () => {
    expect(scopeOf('log_format main\n  "$remote_addr"\n  off;', 'off')).toContain(
      'constant.language',
    );
  });

  it('starts a comment only where a token can start', () => {
    expect(scopeOf('# hello', 'hello')).toContain('comment.line');
    expect(scopeOf('listen 80; # x', 'x')).toContain('comment.line');
    const scopes = tokenize('add_header X-A foo#bar;').map(([, scope]) => scope);
    expect(scopes.join('\n')).not.toContain('comment');
  });

  it('scopes variables, also inside strings', () => {
    expect(scopeOf('return 301 https://$host$request_uri;', 'host')).toContain('variable.other');
    expect(scopeOf('set $a "x${b}y";', '{b}')).toContain('string.quoted.double');
    expect(scopeOf('set $a "x${b}y";', '{b}')).toContain('variable.other');
  });

  it('scopes location modifiers', () => {
    expect(scopeOf('location ~* \\.php$ {}', '~*')).toContain('keyword.operator.modifier');
    expect(scopeOf('location ^~ /static/ {}', '^~')).toContain('keyword.operator.modifier');
  });

  it('embeds Lua in *_by_lua_block bodies up to the matching brace', () => {
    const config = [
      'content_by_lua_block {',
      '  local t = { a = { 1 } }',
      '  ngx.say("}")',
      '}',
      'listen 80;',
    ].join('\n');
    expect(scopeOf(config, 'local')).toContain('meta.embedded.block.lua');
    expect(scopeOf(config, 'local')).toContain('keyword.lua');
    expect(scopeOf(config, '}', 2)).toContain('meta.embedded.block.lua');
    expect(scopeOf(config, 'listen')).toContain('keyword.other.directive');
    expect(scopeOf(config, 'listen')).not.toContain('lua');
  });

  it('takes arguments before a Lua block', () => {
    const config = 'set_by_lua_block $x {\n  return 1\n}\nlisten 80;';
    expect(scopeOf(config, 'x')).toContain('variable.other');
    expect(scopeOf(config, 'return')).toContain('meta.embedded.block.lua');
    expect(scopeOf(config, 'listen')).not.toContain('lua');
  });
});
