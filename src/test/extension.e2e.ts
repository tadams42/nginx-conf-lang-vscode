// Runs inside a VS Code instance (`npm run test:e2e`, @vscode/test-cli) against the server in
// server/, so `npm run fetch-server` (or `npm run package`) must have run first.

import * as assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import * as path from 'node:path';

import * as vscode from 'vscode';

const root = path.join(__dirname, '..', '..');
const fixture = vscode.Uri.file(path.join(root, 'test-fixtures', 'nginx.conf'));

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

suite('nginx-conf-lang', () => {
  let document: vscode.TextDocument;

  suiteSetup(async () => {
    document = await vscode.workspace.openTextDocument(fixture);
    await vscode.window.showTextDocument(document);
    const extension = vscode.extensions.getExtension('tadams42.nginx-conf-lang');
    assert.ok(extension, 'extension not installed');
    await extension.activate();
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
    const expected = execFileSync(path.join(root, 'server', 'nginx-conf'), ['fmt'], {
      input: (await vscode.workspace.fs.readFile(fixture)).toString(),
    }).toString();
    assert.strictEqual(document.getText(), expected);
    await vscode.commands.executeCommand('workbench.action.files.revert');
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
