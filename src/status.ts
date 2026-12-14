// What the status bar shows for one document, from its `nginx/status` notification. No `vscode`
// import, so the unit tests can cover it.

/** The `nginx/status` method (D63 in the server decision log). */
export const STATUS_METHOD = 'nginx/status';

/** Where the server got a document's context from (A91, A125). */
export type ContextSource =
  'root' | 'include' | 'pragma' | 'template' | 'inferred' | 'unknown' | 'foreign';

/** The params of `nginx/status`, as the server sends them. */
export interface StatusParams {
  uri: string;
  settings: {
    file: string | null;
    health: 'ok' | 'warning' | 'error';
    message?: string;
  };
  roots: string[];
  context: {
    source: ContextSource;
    contexts: string[];
    table?: string;
  };
}

/** What clicking the item does. */
export type Click = { kind: 'changeLanguage' } | { kind: 'open'; uri: string };

export interface StatusView {
  /** The item's text, with `$(icon)` syntax. */
  text: string;
  /** Markdown for the tooltip. */
  tooltip: string;
  /** Picks the item's background: the settings file's health. */
  severity: 'ok' | 'warning' | 'error';
  click?: Click;
}

/** The last path segment of a URI, decoded. */
export function fileName(uri: string): string {
  const path = uri.replace(/[?#].*$/, '').replace(/\/+$/, '');
  const last = path.slice(path.lastIndexOf('/') + 1);
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** The top level's context as a label: `http`, `server | location`, `map entries`. */
function contextLabel(context: StatusParams['context']): string {
  if (context.table) {
    return `${context.table} entries`;
  }
  if (context.contexts.length === 0) {
    return 'any context';
  }
  return context.contexts.join(' | ');
}

const SOURCE_NOTE: Record<Exclude<ContextSource, 'foreign'>, string> = {
  root: 'It is a root.',
  include: 'Context from where the roots include it.',
  pragma: 'Context from its `# nginx-conf: context=...` pragma.',
  template: 'Context from its Docker template suffix.',
  inferred: 'No root includes it. Context inferred from its contents.',
  unknown:
    "No root includes it, and its contents don't tell its context: any directive is allowed.",
};

/** Escapes text for a Markdown tooltip. */
function md(text: string): string {
  return text.replace(/[\\`*_{}[\]<>()#+\-.!|]/g, '\\$&');
}

/** The status bar item for a document's last `nginx/status`. */
export function render(status: StatusParams): StatusView {
  const { settings, roots, context } = status;
  const lines: string[] = [];
  let text: string;
  let click: Click | undefined;

  if (context.source === 'foreign') {
    text = '$(circle-slash) not nginx configuration';
    lines.push(
      "This file doesn't look like nginx configuration, and no root includes it, so nginx-conf " +
        'leaves it alone: no diagnostics, formatting or semantic highlighting.',
      '',
      'Click to change the language mode.',
    );
    click = { kind: 'changeLanguage' };
  } else {
    let where: string;
    if (roots.length === 0) {
      where = 'no root';
    } else {
      where = fileName(roots[0] ?? '');
      if (roots.length > 1) {
        where += ` +${roots.length - 1}`;
      }
    }
    // An orphan whose context is a guess gets a warning icon (A91); a pragma or a template
    // suffix declares it.
    const guessed =
      roots.length === 0 && (context.source === 'inferred' || context.source === 'unknown');
    text = `${guessed ? '$(warning) ' : ''}nginx: ${where} › ${contextLabel(context)}`;
    lines.push(SOURCE_NOTE[context.source]);
    if (roots.length > 0 && context.source !== 'root') {
      lines.push('', `Root${roots.length > 1 ? 's' : ''}:`, '');
      for (const root of roots) {
        lines.push(`- ${md(fileName(root))}`);
      }
    }
    const first = roots[0];
    if (first !== undefined && context.source !== 'root') {
      click = { kind: 'open', uri: first };
    }
  }

  if (settings.file) {
    lines.push('', `Settings: ${md(fileName(settings.file))}`);
  }
  // A foreign file ignores the settings, so it doesn't show their health either.
  const foreign = click?.kind === 'changeLanguage';
  const severity = foreign ? 'ok' : settings.health;
  if (severity !== 'ok') {
    // One icon: the settings file's replaces an orphan's warning.
    text = `$(${severity}) ${text.replace(/^\$\(warning\) /, '')}`;
    const fallback = `The settings file has ${severity === 'error' ? 'an error' : 'warnings'}.`;
    lines.push('', md(settings.message ?? fallback));
    // Broken settings matter more than the root.
    if (settings.file) {
      lines.push('', 'Click to open it.');
      click = { kind: 'open', uri: settings.file };
    }
  } else if (click?.kind === 'open') {
    lines.push('', 'Click to open the root.');
  }

  return { text, tooltip: lines.join('\n'), severity, click };
}
