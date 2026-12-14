// Other installed extensions that register an nginx language of their own. No `vscode` import,
// so the unit tests can cover it.

/** What the check needs of an installed extension (`vscode.Extension`). */
export interface InstalledExtension {
  id: string;
  packageJSON: unknown;
}

export interface Competitor {
  id: string;
  /** Its display name, or its id when it has none. */
  name: string;
  /** The language id it registers: `NGINX`, `nginx`, ... */
  language: string;
}

interface Manifest {
  displayName?: unknown;
  contributes?: { languages?: { id?: unknown }[] };
}

/**
 * The extensions other than `self` that register a language whose id is `nginx` in any case.
 * `NGINX` is a different language to VS Code and competes for the same files; a second `nginx`
 * brings a second grammar and often a second formatter (D108).
 */
export function competitors(extensions: readonly InstalledExtension[], self: string): Competitor[] {
  const found: Competitor[] = [];
  for (const extension of extensions) {
    if (extension.id.toLowerCase() === self.toLowerCase()) {
      continue;
    }
    const manifest = (extension.packageJSON ?? {}) as Manifest;
    const languages = Array.isArray(manifest.contributes?.languages)
      ? manifest.contributes.languages
      : [];
    const language = languages
      .map((l) => l?.id)
      .find((id): id is string => typeof id === 'string' && id.toLowerCase() === 'nginx');
    if (language !== undefined) {
      const name = typeof manifest.displayName === 'string' ? manifest.displayName : extension.id;
      found.push({ id: extension.id, name, language });
    }
  }
  return found;
}

/** The notice for competitors not noticed before, or nothing when there are none. */
export function notice(found: readonly Competitor[]): string | undefined {
  if (found.length === 0) {
    return undefined;
  }
  const names = found.map((c) => `"${c.name}" (${c.id})`).join(', ');
  const them = found.length === 1 ? 'it' : 'them';
  const registers = found.length === 1 ? 'registers its own' : 'register their own';
  return (
    `nginx-conf: ${names} ${registers} nginx language, which competes with this extension for ` +
    `the same files. Highlighting, formatting and diagnostics may come from either. ` +
    `Disable or uninstall ${them}.`
  );
}
