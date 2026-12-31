# Dependency status (version 0.3.0)

The application ships **no runtime dependencies**: React and the fonts are bundled by Vite, SQLite is built into Electron. Every finding below is in the build tool chain (`electron-builder`) or in Electron's downloader, and none of that code runs inside the installed app.

## What was fixed
| Issue | Cause | Fix |
|---|---|---|
| `tar` advisory (high) | `electron-builder` > `app-builder-lib`, `node-gyp` | override `tar` to `^8.1.10` |
| `semver` advisory | nested copy under `app-builder-lib` | override to `^7.8.6` (same major) |
| `electron-winstaller` unapproved install script; deprecated `rimraf@2`, `temp` | Squirrel.Windows packager, a target this project never builds | replaced by a small stub (`tools/stubs/`) that explains itself if the Squirrel target is ever requested |

## What remains, and why
| Item | Comes from | Why it stays |
|---|---|---|
| `glob@7.2.3` advisory and deprecation, `inflight@1.0.6` deprecation | `@electron/asar@3.4.1`, pinned exactly by `app-builder-lib` | `glob` 9+ has a different API; `@electron/asar` 4 is ESM-only. The advisory needs attacker-controlled ignore patterns; ours are fixed in `electron-builder.yml` |
| `minimatch` advisories (moderate) | `app-builder-lib`, `@electron/universal` | patched only in a new ESM-only major. Needs attacker-controlled patterns |
| `plist` advisory (reported as high, and propagated to `@electron/osx-sign`, `@electron/universal`, `app-builder-lib`) | macOS signing code only | patched only in an ESM-only major that `@electron/osx-sign` cannot load. Never executed for Windows builds |
| `boolean@3.2.0` deprecation | Electron's own downloader (`@electron/get` > `global-agent`) | no replacement upstream; not a vulnerability |

`npm audit` only offers `--force`, which would **downgrade** electron-builder. Do not run it. Re-check after each electron-builder release; when upstream updates, delete the matching override.

Advisory counts change as new ones are published. On 23 December 2026 `npm audit` reported 7 (3 moderate, 4 high); all four "high" entries are the single `plist` advisory.
