# Dev notes

Every command below is run from the repository root. Node comes from `.node-version`, through
`fnm`:

```sh
fnm use
npm ci
```

`npm ci` warns that the install scripts of `esbuild` and `@vscode/vsce-sign` were blocked. That's
harmless: esbuild finds its binary through an optional dependency, and `vsce-sign` is only used for
signing, which this repository doesn't do.

## Layout

| path                        | what                                                                        |
| --------------------------- | --------------------------------------------------------------------------- |
| `package.json`              | the extension manifest: languages, grammars, settings, `serverVersion`      |
| `src/extension.ts`          | the language client that starts `nginx-conf lsp`                            |
| `src/serverPath.ts`         | which binary to start (`server.path` or the bundled one), its environment   |
| `src/status.ts`             | the status bar item's text, tooltip and click, from `nginx/status`          |
| `src/competitors.ts`        | other installed extensions that register an nginx language                  |
| `src/*.test.ts`             | unit tests (vitest)                                                         |
| `src/test/extension.e2e.ts` | end-to-end tests, run inside VS Code                                        |
| `syntaxes/`                 | the TextMate grammar and its Markdown injection                             |
| `scripts/targets.mjs`       | VS Code target → server release archive, a copy of the server's table       |
| `scripts/fetch-server.mjs`  | puts the pinned server release for one target into `server/`                |
| `scripts/package.mjs`       | one VSIX per target                                                         |
| `server/`                   | downloaded, ignored by git: binary, notices, the two settings schemas       |
| `test-fixtures/`            | the workspace the end-to-end tests open, with an Apache file in `conf.d/`   |

The design is in `docs/design.md`. Decisions that involve the server (ids such as A84) are in the
decision log of the server repository, `docs/design/README.md`.

## Building and testing

```sh
npm run fetch-server   # server/ for this machine; `-- linux-x64` for another target
npm run compile        # tsc --noEmit
npm test               # unit tests
npm run test:e2e       # end-to-end tests in VS Code
npm run package        # VSIX for this machine; `-- darwin-arm64 win32-x64` or `-- --all`
```

Things to know:

- **Fetch the server first.** `src/manifest.test.ts` checks every key of the bundled
  `server/nginx-conf-lang.schema.json` against the settings `package.json` declares. Without `server/`
  that test is _skipped_, and `npm test` is still green.
- **`npm run package -- --all` leaves the last target's binary in `server/`** (a Windows one). Run
  `npm run fetch-server` again before F5 or `test:e2e`.
- **Downloads are cached** in `node_modules/.cache/nginx-conf/<version>/` and checked against the
  release's `.sha256` files. Delete the directory to force a fresh download.
- **`test:e2e` downloads a VS Code build** into `.vscode-test/` on its first run (about 200 MB)
  and opens a window for a few seconds. CI runs it under `xvfb-run`. Other installed extensions
  are disabled in that instance.
- **F5** opens an Extension Development Host (`.vscode/launch.json`), with esbuild in watch mode.

CI (`.github/workflows/ci.yml`) runs all of the above on every push, packages every target, and
keeps the VSIX files as the run's `vsix` artifact for 14 days:

```sh
gh run download <run id> -n vsix -D /tmp/vsix
```

Lint workflows before pushing:

```sh
actionlint
```

This repository uses SHA-1 object ids, so the plain `actions/checkout` works. The server repository
uses SHA-256 and has to check out by hand; don't copy its workflows here as they are.

## Trying it in your own VS Code

```sh
npm run package
code --install-extension nginx-conf-lang-0.0.1-linux-x64.vsix --force
```

Then "Developer: Reload Window". `--force` replaces an installed copy of the same version.
`code --list-extensions --show-versions | grep nginx` shows what's installed, and
`code --uninstall-extension tadams42.nginx-conf-lang` removes it.

For a server built from source, leave the VSIX installed and set `nginx-conf-lang.server.path` to
`~/projects/nginx-conf-lang/target/debug/nginx-conf`. "nginx-conf: Restart server" picks up a new
build.

Over Remote-SSH, the extension runs on the remote machine (`extensionKind: ["workspace"]`). Install
the VSIX for the remote's platform from a remote window: "Extensions: Install from VSIX...".

## Updating the server

The server version is `serverVersion` in `package.json`, without the `v`:

1. Set `serverVersion` to the new release, then `npm run fetch-server`.
2. `npm test`. A failure in `manifest.test.ts` names server settings that are new in this release.
   Declare each one under `contributes.configuration` with `"type": [..., "null"]` and
   `"default": null` (A38), with the description from the schema. A second test then compares
   `minimum`, `maximum` and the values of closed sets with the schema; an `enum` lists `null` last.
3. `npm run test:e2e`. The formatting tests compare against the bundled `nginx-conf fmt` (with
   `--no-config` and the matching flags), so they follow formatter changes by themselves.
4. If the server's release targets changed (its `docs/design/vscode-integration.md`), change
   `scripts/targets.mjs` and its test to match.
5. Commit as `build: bumped server to v0.2.0` and release the extension (below).

## Dependencies

- **`@types/vscode` must not be newer than `engines.vscode`.** `vsce package` refuses when it is.
  The floor is `vscode-languageclient`'s own `engines.vscode` (D61): check it with
  `npm view vscode-languageclient engines` before upgrading the client, and raise both together.
- `npm audit` reports issues in `@vscode/vsce`'s dependency tree. It's a dev dependency that never
  ships in the VSIX; upgrade vsce when a fixed release exists, not with `npm audit fix --force`,
  which downgrades it.

## Releasing

The release is cut from `main`. There is no release branch.

1. Rename `## unreleased` in `CHANGELOG.md` to `## vX.Y.Z (date)`, and start a new, empty
   `## unreleased` above it.

2. Bump the version. Use plain `x.y.z` with no `-rc.1` suffix: the Marketplace rejects SemVer
   prerelease suffixes. See "Pre-releases" below for the alternative.

   ```sh
   npm version 0.0.2 --no-git-tag-version   # package.json and package-lock.json
   git commit -am "build: bumped version to v0.0.2"
   git tag v0.0.2
   ```

   `--no-git-tag-version` stops npm from committing and tagging with its own message.

3. Push the commit and the tag:

   ```sh
   git push origin main
   git push origin v0.0.2
   ```

   **Not `--follow-tags`.** That flag pushes annotated tags only, and `git tag v0.0.2` makes a
   lightweight one. The commit would go out without the tag, and no release would start. Check
   with `git ls-remote --tags origin`.

4. The tag starts `.github/workflows/release.yml`. It checks that the tag is `v` plus `version`
   from `package.json`, runs all the tests, packages every target, and creates a GitHub release,
   marked prerelease, with the VSIX files attached. Watch it with `gh run watch`.

It publishes nothing to the VS Code Marketplace or Open VSX (A84). The next section is the
checklist for when that changes.

## Publishing to the Marketplace and Open VSX

Neither registry has this extension yet. The `tadams42` publisher already exists on both, from
`tablefmt-vscode`, which publishes to the Marketplace from CI. Read its
`.github/workflows/release.yml` for a working example. Both registries support **trusted
publishing**: the workflow gets a short-lived OIDC token from GitHub and swaps it for a publish
token, so there's no personal access token to store, rotate or leak.

### Before the first publish

- **The id is permanent.** `publisher.name` (`tadams42.nginx-conf-lang`, D59) can't be renamed
  after publishing. Changing it later means a new extension, and users have to reinstall.
  `editor.defaultFormatter` in `configurationDefaults` repeats it, and a test checks the two match.
- **A version number can be used once.** Neither registry lets you publish the same version
  again, even after unpublishing it. A failed or broken release means a new version number.
- **Don't unpublish.** On the Marketplace, unpublishing removes the extension with every version
  and its install count. Deprecate it, or publish a fixed version instead.
- **The README is the Marketplace page.** vsce resolves its relative links against `repository`
  in `package.json` (branch `HEAD`), rejects `http:` images, and rejects SVG images except badges
  from known providers. The "Installing" section, which says the extension isn't on the
  marketplaces, needs rewriting.
- **The icon** is `images/icon.png` (256×256; the Marketplace wants a PNG of at least 128×128,
  not an SVG), rendered from `images/icon.svg` with
  `inkscape images/icon.svg -w 256 -h 256 -o images/icon.png`. `.vscodeignore` lets only listed
  files into the VSIX, so a renamed icon needs its line there changed too. `CHANGELOG.md` is listed
  as well; the Marketplace shows it as a tab.
- **The license** is `LICENSE` (MIT). vsce stops with an interactive prompt if it's missing, which
  hangs CI.

### Setting up the Marketplace

1. On the publisher page, <https://marketplace.visualstudio.com/manage/publishers/tadams42>, open
   **Trusted Publishing** and add a policy for repository `tadams42/nginx-conf-lang-vscode`,
   workflow `release.yml` (the file name, not its path), and no environment. tablefmt's policy
   names its own repository, so it doesn't cover this one.
2. Nothing else is needed: no PAT, no repository secret.

Marketplace PATs, if one is ever needed, are Azure DevOps tokens, not Marketplace ones. Manage them
at `https://dev.azure.com/<org>/_usersSettings/tokens`; <https://aex.dev.azure.com/me> lists your
organizations. They need the "Marketplace (Manage)" scope.

### Setting up Open VSX

Open VSX is a separate registry (Eclipse Foundation) with no sync from the Marketplace. VSCodium,
Cursor, Windsurf and Gitpod install from it. It needs:

1. **An Eclipse account** with the Publisher Agreement signed, linked to the GitHub login on
   open-vsx.org. Done once, for tablefmt. The Eclipse profile's "GitHub Username" field has to say
   `tadams42`, or the link fails.
2. **The `tadams42` namespace, claimed.** It exists, but the claim is still pending as of
   2026-12-12: <https://github.com/EclipseFdn/open-vsx.org/issues/17150>. Until it's approved,
   trusted publishing fails with "No trusted publisher matches the presented token". tablefmt's
   Open VSX step is `continue-on-error` for that reason.
3. **A trusted publisher for this extension** at
   <https://open-vsx.org/user-settings/trusted-publishers>: repository
   `tadams42/nginx-conf-lang-vscode`, workflow `release.yml`. On Open VSX these are per extension,
   unlike the Marketplace's per-repository policy.

Not tried yet: whether either registry accepts an extension's very first version through trusted
publishing. tablefmt switched to it after its first versions were published with a PAT. If the
first publish is refused, publish that one version by hand with a short-lived token and delete the
token afterwards:

```sh
npx vsce publish --packagePath ./*.vsix -p <azure devops PAT>
npx ovsx publish --packagePath ./*.vsix -p <open vsx token>
```

### Changing the release workflow

1. Add `ovsx` as a dev dependency: `npm install --save-dev ovsx`. That pins the version CI uses,
   instead of whatever `npx` downloads. `--trusted-publishing` needs ovsx 1.3.0 or newer, and
   `--oidc` needs vsce 4.1.0 or newer. Both are already met.
2. In `release.yml`, give the job `id-token: write` next to `contents: write`. Without it, GitHub
   issues no OIDC token.
3. After "Create the GitHub release", add:

   ```yaml
   - name: Publish to the VS Code Marketplace
     run: npx vsce publish --oidc --packagePath ./*.vsix

   - name: Publish to Open VSX
     run: npx ovsx publish --trusted-publishing --packagePath ./*.vsix
   ```

   Both take every target's VSIX in one call, so all platforms of a version go out together. Don't
   publish one target at a time. A version with only some platforms leaves users on the others
   with nothing to update to.

4. Drop `--prerelease` from `gh release create`, or keep it only for marketplace pre-releases (see
   "Pre-releases" below).
5. Run `actionlint`.
6. Update the docs in the same commit: the A84 row in the server's decision log, "Packaging and
   publishing" in `docs/design.md`, the "Installing" section of `README.md`, and the publishing line
   in `CLAUDE.md`.

The GitHub release step stays first, so a publish that fails still leaves the VSIX files on GitHub.
Re-running only the failed step with `gh run rerun <id> --failed` reruns the whole job, including
the publish that already succeeded. Add `--skip-duplicate` to both publish commands so that a rerun
passes the registry that already has the version.

### Pre-releases

The Marketplace has a pre-release channel: users opt in per extension with "Switch to Pre-Release
Version". It doesn't use SemVer suffixes. A pre-release is a normal `x.y.z` published with
`--pre-release` (both `vsce` and `ovsx` take the flag), and users on the pre-release channel get
whichever version number is highest. The usual convention: odd minor versions for pre-releases
(`0.1.x`), even minor versions for releases (`0.2.x`). A pre-release can never have the same
number as a release. If pre-releases are wanted, the release workflow needs a way to tell the two
apart, such as the parity of the minor version.
