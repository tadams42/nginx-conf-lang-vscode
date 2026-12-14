import { constants as fsConstants } from 'node:fs';
import { access, chmod } from 'node:fs/promises';
import * as os from 'node:os';

import * as vscode from 'vscode';
import {
  LanguageClient,
  type LanguageClientOptions,
  type ServerOptions,
} from 'vscode-languageclient/node';

import { competitors, notice } from './competitors';
import { resolveServer, serverEnv, type ServerBinary } from './serverPath';
import { render, STATUS_METHOD, type StatusParams } from './status';

/** The settings section, the client id (so `nginx-conf-lang.trace.server` works) and the
 * section the server pulls with `workspace/configuration` (A36). */
const SECTION = 'nginx-conf-lang';

/** Settings read when the server starts; a change restarts it. */
const RESTART_KEYS = ['server.path', 'server.extraEnv'].map((key) => `${SECTION}.${key}`);

/** The custom request that rereads every file and rescans every folder (A103). */
const RELOAD_METHOD = 'nginx/reloadWorkspace';

/** Context key set while the running server announces `nginx/reloadWorkspace`. */
const RELOAD_CONTEXT = `${SECTION}.supportsReloadWorkspace`;

let client: LanguageClient | undefined;
let output: vscode.LogOutputChannel | undefined;
let statusBar: StatusBar | undefined;

/** What the extension returns from `activate`, for the end-to-end tests. */
export interface Api {
  /** The last `nginx/status` the server sent for a document. */
  statusOf(uri: vscode.Uri): StatusParams | undefined;
}

export async function activate(context: vscode.ExtensionContext): Promise<Api> {
  output = vscode.window.createOutputChannel('nginx-conf', { log: true });
  statusBar = new StatusBar();
  context.subscriptions.push(
    output,
    statusBar,
    vscode.commands.registerCommand(`${SECTION}.restartServer`, () => restart(context)),
    vscode.commands.registerCommand(`${SECTION}.reloadWorkspace`, reloadWorkspace),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (RESTART_KEYS.some((key) => event.affectsConfiguration(key))) {
        void restart(context);
      }
    }),
  );
  context.subscriptions.push(vscode.extensions.onDidChange(() => void noticeCompetitors(context)));
  void noticeCompetitors(context);
  await start(context);
  return { statusOf: (uri) => statusBar?.statusOf(uri) };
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
  statusBar?.clear();
  void vscode.commands.executeCommand('setContext', RELOAD_CONTEXT, false);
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
  // Before start: the server describes every open document right after it opens. A server
  // without `nginx/status` never sends one, and the item stays hidden.
  started.onNotification(STATUS_METHOD, (params: StatusParams) => {
    if (client === started) {
      statusBar?.set(started.protocol2CodeConverter.asUri(params.uri), params);
    }
  });
  try {
    await started.start();
  } catch (error) {
    client = undefined;
    void vscode.window.showErrorMessage(`nginx-conf: the server didn't start: ${error}`);
    return;
  }
  const info = started.initializeResult?.serverInfo;
  output?.info(`server ${info?.name ?? '?'} ${info?.version ?? '(no version)'}`);
  const experimental = started.initializeResult?.capabilities.experimental as
    Record<string, unknown> | undefined;
  void vscode.commands.executeCommand(
    'setContext',
    RELOAD_CONTEXT,
    !!experimental?.[RELOAD_METHOD],
  );
}

/** The `globalState` key of the competing extensions already noticed. */
const NOTICED_KEY = 'competitorsNoticed';

/**
 * Tells the user, once per extension, about other extensions that register an nginx language of
 * their own (D108). A disabled extension isn't listed, so disabling one settles it.
 */
async function noticeCompetitors(context: vscode.ExtensionContext): Promise<void> {
  const noticed = new Set(context.globalState.get<string[]>(NOTICED_KEY, []));
  const fresh = competitors(vscode.extensions.all, context.extension.id).filter(
    (c) => !noticed.has(c.id),
  );
  const text = notice(fresh);
  if (!text) {
    return;
  }
  for (const competitor of fresh) {
    noticed.add(competitor.id);
  }
  await context.globalState.update(NOTICED_KEY, [...noticed]);
  output?.warn(text);
  const show = 'Show Extensions';
  if ((await vscode.window.showWarningMessage(text, show)) === show) {
    // Lists every installed nginx extension, this one too.
    await vscode.commands.executeCommand('workbench.extensions.search', '@installed nginx');
  }
}

async function reloadWorkspace(): Promise<void> {
  const running = client;
  if (!running) {
    void vscode.window.showWarningMessage('nginx-conf: the server is not running.');
    return;
  }
  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Window, title: 'nginx-conf: reloading the workspace' },
    () => running.sendRequest(RELOAD_METHOD),
  );
}

/**
 * The status bar item: the active nginx document's roots and context, from the last
 * `nginx/status` the server sent for it (D63).
 */
class StatusBar implements vscode.Disposable {
  private readonly item = vscode.window.createStatusBarItem(
    `${SECTION}.status`,
    vscode.StatusBarAlignment.Right,
    100,
  );
  private readonly byUri = new Map<string, StatusParams>();
  private readonly subscriptions: vscode.Disposable[];

  constructor() {
    this.item.name = 'nginx-conf';
    this.subscriptions = [
      this.item,
      vscode.window.onDidChangeActiveTextEditor(() => this.update()),
      // Changing the language mode closes the document and opens it again.
      vscode.workspace.onDidOpenTextDocument(() => this.update()),
      vscode.workspace.onDidCloseTextDocument((document) => {
        this.byUri.delete(document.uri.toString());
        this.update();
      }),
    ];
  }

  statusOf(uri: vscode.Uri): StatusParams | undefined {
    return this.byUri.get(uri.toString());
  }

  set(uri: vscode.Uri, status: StatusParams): void {
    this.byUri.set(uri.toString(), status);
    this.update();
  }

  clear(): void {
    this.byUri.clear();
    this.update();
  }

  private update(): void {
    const document = vscode.window.activeTextEditor?.document;
    const status = document?.languageId === 'nginx' ? this.statusOf(document.uri) : undefined;
    if (!status) {
      this.item.hide();
      return;
    }
    const view = render(status);
    this.item.text = view.text;
    this.item.tooltip = new vscode.MarkdownString(view.tooltip);
    this.item.backgroundColor =
      view.severity === 'ok'
        ? undefined
        : new vscode.ThemeColor(`statusBarItem.${view.severity}Background`);
    switch (view.click?.kind) {
      case 'changeLanguage':
        this.item.command = {
          title: 'Change Language Mode',
          command: 'workbench.action.editor.changeLanguageMode',
        };
        break;
      case 'open':
        this.item.command = {
          title: 'Open',
          command: 'vscode.open',
          arguments: [vscode.Uri.parse(view.click.uri)],
        };
        break;
      default:
        this.item.command = undefined;
    }
    this.item.show();
  }

  dispose(): void {
    for (const subscription of this.subscriptions) {
      subscription.dispose();
    }
  }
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
