// Runs inside a VS Code instance (`npm run test:e2e`, @vscode/test-cli) against the server in
// server/, so `npm run fetch-server` (or `npm run package`) must have run first.

import * as assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import * as path from 'node:path';

import * as vscode from 'vscode';

const root = path.join(__dirname, '..', '..');
const fixture = vscode.Uri.file(path.join(root, 'test-fixtures', 'nginx.conf'));
const projectFile = path.join(root, 'test-fixtures', 'nginx-conf-lang.json');
const tomlProjectFile = path.join(root, 'test-fixtures', 'nginx-conf-lang.toml');
// An Apache file that the conf.d pattern claims as nginx, though it isn't (A125).
const foreign = vscode.Uri.file(path.join(root, 'test-fixtures', 'conf.d', 'apache.conf'));

/** What `activate` returns (`Api` in src/extension.ts). */
interface Api {
  statusOf(uri: vscode.Uri): { roots: string[]; context: { source: string } } | undefined;
}

/** Retries `probe` until it returns a value, since the server answers after it has parsed. */
async function eventually<T>(probe: () => Promise<T | undefined>, what: string): Promise<T> {
  const deadline = Date.now() + 15_000;
  for (;;) {
    const value = await probe();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() > deadline) {
      throw new Error(`timed out waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** What `nginx-conf fmt` makes of the fixture with these flags, ignoring every settings file. */
async function fmt(...flags: string[]): Promise<string> {
  return execFileSync(path.join(root, 'server', 'nginx-conf'), ['fmt', '--no-config', ...flags], {
    input: (await vscode.workspace.fs.readFile(fixture)).toString(),
  }).toString();
}

/** The fixture as the server formats it, without changing the document. */
async function formatted(document: vscode.TextDocument): Promise<string | undefined> {
  const edits = await vscode.commands.executeCommand<vscode.TextEdit[] | undefined>(
    'vscode.executeFormatDocumentProvider',
    fixture,
    { tabSize: 2, insertSpaces: true },
  );
  if (!edits || edits.length === 0) {
    return undefined;
  }
  let text = document.getText();
  const ordered = [...edits].sort(
    (a, b) => document.offsetAt(b.range.start) - document.offsetAt(a.range.start),
  );
  for (const edit of ordered) {
    const start = document.offsetAt(edit.range.start);
    const end = document.offsetAt(edit.range.end);
    text = text.slice(0, start) + edit.newText + text.slice(end);
  }
  return text;
}

/** Waits until the server formats the fixture as `expected`: a settings change reaches it later. */
async function formatsAs(
  document: vscode.TextDocument,
  expected: string,
  what: string,
): Promise<void> {
  let last: string | undefined;
  try {
    await eventually(async () => {
      last = await formatted(document);
      return last === expected ? last : undefined;
    }, what);
  } catch (error) {
    assert.strictEqual(last, expected, String(error));
  }
}

const settings = () => vscode.workspace.getConfiguration('nginx-conf-lang');

suite('nginx-conf-lang', () => {
  let document: vscode.TextDocument;
  let api: Api;

  suiteSetup(async () => {
    document = await vscode.workspace.openTextDocument(fixture);
    await vscode.window.showTextDocument(document);
    const extension = vscode.extensions.getExtension<Api>('tadams42.nginx-conf-lang');
    assert.ok(extension, 'extension not installed');
    api = await extension.activate();
  });

  test('claims nginx.conf as nginx', () => {
    assert.strictEqual(document.languageId, 'nginx');
  });

  test('formats like `nginx-conf fmt`', async () => {
    const edits = await eventually(async () => {
      const result = await vscode.commands.executeCommand<vscode.TextEdit[] | undefined>(
        'vscode.executeFormatDocumentProvider',
        fixture,
        { tabSize: 2, insertSpaces: true },
      );
      return result && result.length > 0 ? result : undefined;
    }, 'formatting edits');
    const edit = new vscode.WorkspaceEdit();
    edit.set(fixture, edits);
    assert.ok(await vscode.workspace.applyEdit(edit));
    const expected = await fmt();
    assert.strictEqual(document.getText(), expected);
    await vscode.commands.executeCommand('workbench.action.files.revert');
  });

  test('editor defaults agree with the default formatting', async () => {
    const editor = vscode.workspace.getConfiguration('editor', { languageId: 'nginx' });
    const tabSize = editor.get<number>('tabSize');
    const insertSpaces = editor.get<boolean>('insertSpaces');
    const rulers = editor.get<number[]>('rulers');
    assert.strictEqual(insertSpaces, true, 'editor.insertSpaces');
    assert.strictEqual(editor.get<boolean>('detectIndentation'), false, 'editor.detectIndentation');
    assert.deepStrictEqual(rulers?.length, 1, 'editor.rulers');
    const asEditor = await fmt(
      '--indent-style',
      'space',
      `--indent-width=${tabSize}`,
      `--line-width=${rulers?.[0]}`,
    );
    assert.strictEqual(asEditor, await fmt(), 'editor defaults differ from the formatter defaults');
    await formatsAs(document, asEditor, 'default formatting');
  });

  test('formats with the format.* editor settings', async () => {
    const global = vscode.ConfigurationTarget.Global;
    try {
      await settings().update('format.indentStyle', 'tab', global);
      await settings().update('format.indentWidth', 4, global);
      await settings().update('format.lineWidth', 80, global);
      await formatsAs(
        document,
        await fmt('--indent-style', 'tab', '--indent-width', '4', '--line-width', '80'),
        'formatting with editor settings',
      );

      // The settings file wins over the editor for format.* (A77).
      await writeFile(
        projectFile,
        '{\n  // tabs from the editor stay\n  "format": { "indentWidth": 3, },\n}\n',
      );
      await formatsAs(
        document,
        await fmt('--indent-style', 'tab', '--indent-width', '3', '--line-width', '80'),
        'formatting with nginx-conf-lang.json',
      );

      // In one directory the TOML file wins over the JSON one (A129), its keys in kebab-case.
      await writeFile(tomlProjectFile, '[format]\nindent-width = 2\n');
      await formatsAs(
        document,
        await fmt('--indent-style', 'tab', '--indent-width', '2', '--line-width', '80'),
        'formatting with nginx-conf-lang.toml',
      );
    } finally {
      await rm(tomlProjectFile, { force: true });
      await rm(projectFile, { force: true });
      for (const key of ['format.indentStyle', 'format.indentWidth', 'format.lineWidth']) {
        await settings().update(key, undefined, global);
      }
    }
    await formatsAs(document, await fmt(), 'default formatting again');
  });

  test('validates nginx-conf-lang.json with the bundled schema', async () => {
    try {
      await writeFile(
        projectFile,
        '{\n  // a comment is fine\n  "format": { "indentWidth": 9 },\n}\n',
      );
      const file = await vscode.workspace.openTextDocument(projectFile);
      assert.strictEqual(file.languageId, 'jsonc');
      await vscode.window.showTextDocument(file);
      const diagnostics = await eventually(async () => {
        const found = vscode.languages.getDiagnostics(file.uri);
        return found.length > 0 ? found : undefined;
      }, 'schema diagnostics');
      const described = diagnostics.map((d) => `${d.source}: ${d.message}`).join('; ');
      // The server reports it too; the schema's error is the one that needs no server.
      assert.ok(
        diagnostics.some((d) => d.source !== 'nginx-conf' && file.getText(d.range) === '9'),
        described,
      );
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    } finally {
      await rm(projectFile, { force: true });
    }
    await vscode.window.showTextDocument(document);
  });

  test('reports the status of a root', async () => {
    const status = await eventually(async () => api.statusOf(fixture), 'nginx/status');
    assert.strictEqual(status.context.source, 'root');
  });

  test('tells a file that is not nginx', async () => {
    const file = await vscode.workspace.openTextDocument(foreign);
    assert.strictEqual(file.languageId, 'nginx');
    await vscode.window.showTextDocument(file);
    const status = await eventually(async () => api.statusOf(foreign), 'nginx/status');
    assert.strictEqual(status.context.source, 'foreign');
    assert.deepStrictEqual(status.roots, []);
    await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    await vscode.window.showTextDocument(document);
  });

  test('hovers a directive', async () => {
    const hover = await eventually(async () => {
      const result = await vscode.commands.executeCommand<vscode.Hover[]>(
        'vscode.executeHoverProvider',
        fixture,
        new vscode.Position(0, 3),
      );
      return result.length > 0 ? result : undefined;
    }, 'a hover');
    const text = hover
      .flatMap((h) => h.contents)
      .map((c) => (typeof c === 'string' ? c : c.value))
      .join('\n');
    assert.match(text, /worker_processes/);
  });

  test('reports a syntax error', async () => {
    const broken = await vscode.workspace.openTextDocument({
      language: 'nginx',
      content: 'http {\n  server {\n',
    });
    const diagnostics = await eventually(async () => {
      const found = vscode.languages.getDiagnostics(broken.uri);
      return found.length > 0 ? found : undefined;
    }, 'diagnostics');
    assert.match(diagnostics[0]?.message ?? '', /unexpected end of file/);
  });
});
