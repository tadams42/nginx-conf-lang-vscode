## unreleased

## v0.3.0 (2026-12-16)

- breaking: bundles `nginx-conf` 0.3.0, whose project settings file is `.nginx-conf-lang.toml`
  only; `nginx-conf-lang.toml`, `.nginx-conf-lang.json` and `nginx-conf-lang.json` are no longer
  read. Rename the file, and convert a JSON one to TOML with the keys in kebab-case. JSON
  settings files are no longer validated
- feat: every `.nginx-conf-lang.toml` in a workspace folder is read, each covering its own
  directory, so a repository holding several servers' configurations can give each its own
  `roots` and `path-mappings` (`nginx-conf` 0.3.0)

## v0.2.1 (2026-12-14)

- build: published to the VS Code Marketplace and Open VSX by the release workflow, for every
  platform; no changes to the extension itself

## v0.2.0 (2026-12-14)

The first public release, bundling the `nginx-conf` 0.2.0 language server and formatter. It is
still work in progress: the request simulator, the resolved configuration view and the include
graph view are not built yet.

- feat: the `nginx` language for `nginx.conf`, `mime.types`, the `*_params` files, `*.conf` under
  an `nginx` directory or `conf.d`, files in `sites-available` and `sites-enabled`, `*.nginx`,
  `*.nginxconf` and `*.template` under an `nginx` directory; others through `files.associations`
- feat: syntax highlighting before the server starts and where it doesn't reach (diffs, hovers),
  with Lua highlighted inside `*_by_lua_block` bodies, and in `nginx` code blocks in Markdown
- feat: the bundled server brings formatting, diagnostics, quick fixes, completion, hover
  documentation, signature help, go to definition, find references, rename, workspace symbols,
  document links, outline, folding and semantic highlighting, each file checked in the context its
  root config includes it in
- feat: editor defaults under `[nginx]` that type what the formatter writes: 4 spaces, no
  indentation detection, a ruler at 100 columns, and this extension as the formatter
- feat: every server setting under `nginx-conf-lang.*`, and validation of the project settings
  files `nginx-conf-lang.json` (built in) and `nginx-conf-lang.toml` (with Even Better TOML), which
  win over the editor's settings
- feat: a status bar item showing the active file's root and context, warning about a file no root
  includes and about a settings file with problems; click it to open the root or the settings file
- feat: files of other tools that the name patterns catch, such as Apache sites in
  `sites-available`, are left alone; the status bar says "not nginx configuration" and changes the
  language mode when clicked
- feat: a one-time warning naming other installed extensions that register an nginx language
- feat: "nginx-conf: Restart server" and "nginx-conf: Reload workspace" commands
- feat: one VSIX per platform (Linux and Alpine x64 and arm64, macOS, Windows), running next to the
  files over Remote-SSH, WSL and in dev containers; `nginx-conf-lang.server.path` runs any other
  `nginx-conf` binary
