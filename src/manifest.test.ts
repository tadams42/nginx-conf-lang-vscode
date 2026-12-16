import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const declared: Record<string, unknown> = manifest.contributes.configuration.properties;
const schemaPath = join(root, 'server', 'nginx-conf-lang.toml.schema.json');

interface Schema {
  properties?: Record<string, Schema>;
  definitions?: Record<string, Schema>;
  allOf?: Schema[];
  anyOf?: Schema[];
  oneOf?: Schema[];
  $ref?: string;
  const?: unknown;
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
}

/** The definition a node refers to, directly or through `allOf` or `anyOf`. */
function definition(schema: Schema, node: Schema): Schema | undefined {
  const ref =
    node.$ref ?? (node.allOf ?? node.anyOf)?.find((n) => n.$ref)?.$ref;
  return ref ? schema.definitions?.[ref.replace('#/definitions/', '')] : undefined;
}

/** `indent-style` as the editor's settings spell it: `indentStyle`. */
function camel(key: string): string {
  return key.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

/**
 * Every leaf of the settings file's schema, by dotted key in the editor's spelling
 * (`format.indentStyle`); the file spells keys in kebab-case.
 */
function schemaLeaves(schema: Schema): Map<string, Schema> {
  const leaves = new Map<string, Schema>();
  for (const [key, node] of Object.entries(schema.properties ?? {})) {
    if (key === '$schema') {
      continue;
    }
    const nested = definition(schema, node)?.properties;
    if (nested) {
      for (const [sub, leaf] of Object.entries(nested)) {
        leaves.set(`${camel(key)}.${camel(sub)}`, leaf);
      }
    } else {
      leaves.set(camel(key), node);
    }
  }
  return leaves;
}

/** The values a leaf allows when it is a closed set (`enum`, or `oneOf` of `const`s). */
function allowedValues(schema: Schema, leaf: Schema): unknown[] | undefined {
  const target = definition(schema, leaf) ?? leaf;
  return target.enum ?? target.oneOf?.map((n) => n.const);
}

describe('package.json', () => {
  it('makes this extension the default formatter for nginx', () => {
    const defaults = manifest.contributes.configurationDefaults['[nginx]'];
    expect(defaults['editor.defaultFormatter']).toBe(`${manifest.publisher}.${manifest.name}`);
  });

  // Even Better TOML sends the URL to its server as written, so it can't be relative to the
  // extension: it names the pinned release's asset instead (D104).
  it('points tomlValidation at the pinned release', () => {
    expect(manifest.contributes.tomlValidation).toEqual([
      {
        fileMatch: ['.nginx-conf-lang.toml'],
        url: `https://github.com/tadams42/nginx-conf-lang/releases/download/v${manifest.serverVersion}/nginx-conf-lang.toml.schema.json`,
      },
    ]);
  });

  it('declares every server setting with a null default (A38)', () => {
    for (const [key, value] of Object.entries(declared)) {
      if (key.startsWith('nginx-conf-lang.trace.')) {
        continue;
      }
      expect(value, key).toMatchObject({ default: null });
    }
  });

  it.skipIf(!existsSync(schemaPath))(
    'declares every key of the bundled settings file schema',
    () => {
      const schema = JSON.parse(readFileSync(schemaPath, 'utf8')) as Schema;
      const keys = [...schemaLeaves(schema).keys()];
      expect(keys.length).toBeGreaterThan(5);
      const missing = keys.filter((key) => !(`nginx-conf-lang.${key}` in declared));
      expect(missing, 'server settings not declared in package.json').toEqual([]);
    },
  );

  it.skipIf(!existsSync(schemaPath))(
    'declares the ranges and values the bundled settings file schema allows',
    () => {
      const schema = JSON.parse(readFileSync(schemaPath, 'utf8')) as Schema;
      for (const [key, leaf] of schemaLeaves(schema)) {
        const name = `nginx-conf-lang.${key}`;
        const ours = declared[name] as Schema | undefined;
        if (!ours) {
          continue; // reported by the test above
        }
        expect(ours.minimum, `${name} minimum`).toBe(leaf.minimum);
        expect(ours.maximum, `${name} maximum`).toBe(leaf.maximum);
        const values = allowedValues(schema, leaf);
        if (values) {
          // null is "not set" (A38), on top of what the schema allows.
          expect(ours.enum, `${name} enum`).toEqual([...values, null]);
        }
      }
    },
  );
});
