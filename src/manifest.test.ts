import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const declared: Record<string, unknown> = manifest.contributes.configuration.properties;
const schemaPath = join(root, 'server', 'nginx-conf.schema.json');

interface Schema {
  properties?: Record<string, Schema>;
  definitions?: Record<string, Schema>;
  anyOf?: Schema[];
  $ref?: string;
}

/** Every leaf key of the server's settings schema, dotted (`diagnostics.disabled`). */
function schemaKeys(schema: Schema): string[] {
  const definition = (node: Schema): Schema | undefined => {
    const ref = node.$ref ?? node.anyOf?.find((n) => n.$ref)?.$ref;
    return ref ? schema.definitions?.[ref.replace('#/definitions/', '')] : undefined;
  };
  const keys: string[] = [];
  for (const [key, node] of Object.entries(schema.properties ?? {})) {
    if (key === '$schema') {
      continue;
    }
    const nested = definition(node)?.properties;
    if (nested) {
      keys.push(...Object.keys(nested).map((sub) => `${key}.${sub}`));
    } else {
      keys.push(key);
    }
  }
  return keys;
}

describe('package.json', () => {
  it('makes this extension the default formatter for nginx', () => {
    const defaults = manifest.contributes.configurationDefaults['[nginx]'];
    expect(defaults['editor.defaultFormatter']).toBe(`${manifest.publisher}.${manifest.name}`);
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
    'declares every key of the bundled server settings schema',
    () => {
      const schema = JSON.parse(readFileSync(schemaPath, 'utf8')) as Schema;
      const keys = schemaKeys(schema);
      expect(keys.length).toBeGreaterThan(5);
      for (const key of keys) {
        expect(declared, `nginx-conf-lang.${key}`).toHaveProperty([`nginx-conf-lang.${key}`]);
      }
    },
  );
});
