# CLAUDE.md

The VS Code extension for the `nginx-conf` language server. The server, its design docs and its
decision log live in `~/projects/nginx-conf-lang`; `docs/design.md` here covers the extension side.
Commands, releasing and publishing are in `docs/development_notes.md`. Use `fnm` for Node.

What an edit breaks without a test or build failing:

- **`server/` is a download, not source.** `npm run fetch-server` (or `npm run package`) fills it
  from the release pinned by `serverVersion` in `package.json`. `npm run package -- --all` leaves
  the last target's binary there, so run `npm run fetch-server` again before F5 or `test:e2e`.
- **The manifest test skips without `server/`.** `src/manifest.test.ts` checks that every key of
  the bundled `nginx-conf-lang.toml.schema.json`, converted to camelCase, is declared under
  `nginx-conf-lang.*`. CI fetches the server first; locally, fetch it before trusting a green
  `npm test`. After bumping `serverVersion`, a failure there means new server settings to
  declare, each with `"default": null` (A38).
- **`tomlValidation`'s URL names the pinned server release** (Even Better TOML can't take a
  relative one). A unit test checks it against `serverVersion`; bump both together.
- **The target table** in `scripts/targets.mjs` copies the one in the server's
  `docs/design/vscode-integration.md`. Change both together.
- **The language's `filenames` and `filenamePatterns`** in `package.json` are copied by
  `editor_claims` in the server's `crates/nginx-conf-lang/src/workspace.rs`, which
  `nginx-conf check` uses to name the files no root reaches. Change both together.
- **`@types/vscode` must not be newer than `engines.vscode`**, or `vsce package` refuses. The floor
  comes from `vscode-languageclient`'s own `engines`.
- **A `v*` tag publishes to the Marketplace and Open VSX** (server decision log, A84), and a
  version number can never be reused there. Renaming `release.yml` breaks trusted publishing on
  both registries, whose policies name that file.
- **`CHANGELOG.md` is kept by hand**, as curated notes, not a copy of `git log`. A commit that
  changes something a user would notice adds a line under `## unreleased` itself; internal changes
  get none. The release steps in `docs/development_notes.md` rename that section.
- Lint workflows with `actionlint`. This repository uses SHA-1 object ids, so the plain
  `actions/checkout` works here, unlike in the server repository.
