import { constants as fsConstants } from 'node:fs';
import { access, chmod } from 'node:fs/promises';
import * as os from 'node:os';

import * as vscode from 'vscode';
import {
  LanguageClient,
  type LanguageClientOptions,
  type ServerOptions,
} from 'vscode-languageclient/node';

import { resolveServer, serverEnv, type ServerBinary } from './serverPath';

/** The settings section, the client id (so `nginx-conf-lang.trace.server` works) and the
 * section the server pulls with `workspace/configuration` (A36). */
const SECTION = 'nginx-conf-lang';

/** Settings read when the server starts; a change restarts it. */
const RESTART_KEYS = ['server.path', 'server.extraEnv'].map((key) => `${SECTION}.${key}`);

let client: LanguageClient | undefined;
let output: vscode.LogOutputChannel | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  output = vscode.window.createOutputChannel('nginx-conf', { log: true });
  context.subscriptions.push(
    output,
    vscode.commands.registerCommand(`${SECTION}.restartServer`, () => restart(context)),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (RESTART_KEYS.some((key) => event.affectsConfiguration(key))) {
        void restart(context);
      }
    }),
  );
  await start(context);
}

export async function deactivate(): Promise<void> {
  await stop();
}

async function restart(context: vscode.ExtensionContext): Promise<void> {
  await stop();
  await start(context);
}

async function stop(): Promise<void> {
  const running = client;
  client = undefined;
  if (running) {
    await running.stop().catch((error: unknown) => output?.warn(`stopping the server: ${error}`));
  }
}

async function start(context: vscode.ExtensionContext): Promise<void> {
  const config = vscode.workspace.getConfiguration(SECTION);
  const server = resolveServer(
    config.get<string | null>('server.path'),
    context.extensionPath,
    process.platform,
    os.homedir(),
  );
  if (!(await ensureExecutable(server))) {
    return;
  }
  output?.info(`starting ${server.path} lsp (${server.source})`);

  const env = serverEnv(process.env, config.get<Record<string, unknown> | null>('server.extraEnv'));
  const serverOptions: ServerOptions = {
    command: server.path,
    args: ['lsp'],
    options: { env },
  };
  const clientOptions: LanguageClientOptions = {
    documentSelector: [
      { scheme: 'file', language: 'nginx' },
      { scheme: 'untitled', language: 'nginx' },
    ],
    // Also sent as initializationOptions (D11); the server pulls the same section later.
    initializationOptions: JSON.parse(JSON.stringify(config)) as unknown,
    synchronize: { configurationSection: SECTION },
    outputChannel: output,
  };

  const started = new LanguageClient(SECTION, 'nginx-conf', serverOptions, clientOptions);
  client = started;
  try {
    await started.start();
  } catch (error) {
    client = undefined;
    void vscode.window.showErrorMessage(`nginx-conf: the server didn't start: ${error}`);
    return;
  }
  const info = started.initializeResult?.serverInfo;
  output?.info(`server ${info?.name ?? '?'} ${info?.version ?? '(no version)'}`);
}

/**
 * Checks that the binary exists, and makes the bundled one executable if unpacking dropped its
 * mode. Shows an error and returns false when it can't be run.
 */
async function ensureExecutable(server: ServerBinary): Promise<boolean> {
  try {
    await access(server.path, fsConstants.X_OK);
    return true;
  } catch {
    // fall through
  }
  if (server.source === 'bundled' && process.platform !== 'win32') {
    try {
      await chmod(server.path, 0o755);
      return true;
    } catch {
      // fall through
    }
  }
  const hint =
    server.source === 'setting'
      ? `Check the ${SECTION}.server.path setting.`
      : `This VSIX has no server for ${process.platform}-${process.arch}. ` +
        `Install the VSIX for this platform, or set ${SECTION}.server.path.`;
  const message = `nginx-conf: can't run ${server.path}. ${hint}`;
  output?.error(message);
  void vscode.window.showErrorMessage(message);
  return false;
}
