# Notes for AI coding sessions

## Commands

- Dev: `pnpm dev` (API :7800 with the token `dev-token`, web :5173 with a proxy for `/rpc`, `/api` and `/files`).
  Set `ALTIVOLA_DB_HOME` to a scratch folder so dev runs do not touch your real connections.
- CLI from source: `pnpm cli <command>`, e.g. `pnpm cli conn list`.
- Before saying something is done: `pnpm exec biome ci . && pnpm typecheck && pnpm test && pnpm build`
- After changing any procedure: `pnpm openapi` and commit `apps/api/openapi.json`.
- Desktop app: `pnpm build`, then `pnpm --filter @app/desktop build:app` (needs Rust). The app copies the Node binary
  and `apps/api/dist` in as a sidecar and opens the server's page on 127.0.0.1:7791.
- Release: push a tag `vX.Y.Z`. CI creates the GitHub release, then adds the macOS dmg, the Windows installer and the updater files
  (`latest.json`) to it. The Mac job checks the app signature and runs the bundled Node server with `version`.
  CI promotes the release to latest after both desktop jobs pass and both updater signatures are present. The updater signing key lives in pinguincharming/secrets (`altivola-db/release.env`); never replace it, installed
  apps only trust that key. To test a desktop build without releasing, run `gh workflow run release.yml`; the
  bundles come back as workflow artifacts.

## Rules

- This is a local tool: it runs on the user's machine (as the desktop app) so it can reach databases behind a VPN.
  Do not add a hosted deploy or a Docker image: Pichy DB is desktop only. The desktop app (Tauri) only wraps the
  same server; keep app logic in the server and web.
- The server only answers loopback hosts and needs the per-run token on `/rpc`, `/api` and `/files`. Keep both checks
  on every new route. No CORS.
- Each database has one driver in `packages/core/src/drivers/` behind the `Driver` interface in `types.ts`. SQL
  drivers return cells as text (or null), like psql prints them. MySQL, SQLite and SQL Server share `sqldb.ts`.
- User statements run as written. Values that come from the UI (grid edits) always travel as parameters; identifiers
  are quoted with the dialect's quote function. Never build SQL from user values by joining strings.
- The mongosh parser walks an acorn AST with an allow list. Never use eval, Function or node:vm: AI agents send
  queries too.
- The read-only flag must be checked in every write path (query, apply, import, copy target).
- Every driver change gets an integration test in `packages/core/test/` against a real database (testcontainers).
  MongoDB tests use mongo:7. Cloudflare D1 has no container: its tests run a real SQLite database behind a fake of
  D1's `/raw` endpoint.
- `connections.json` keeps slimdb's format, so slimdb files import as they are.
- UI: shadcn/ui components in `apps/web/src/components/ui`, brand tokens in `packages/ui/tokens.css`. Colours are snow
  white, ink navy and ice (no yellow, no cream); dark mode is near black. Ice is a fill behind ink text, never text on snow or white.
- Docs, comments, and commit messages are in plain, simple English. No em dashes.
- Commit messages use conventional commits: `feat: ...`, `fix(scope): ...`, `chore: ...`, `ci: ...`, `docs: ...`, lowercase after the colon.
- Before ending a session, stop every dev server, preview, browser session and test container you started, and make sure no audio is still playing.
