# Pichy DB guide

Everything about Pichy DB (formerly altivola-db) in one page. For the short version, see the [README](../README.md).

## Features

- **Connections** for PostgreSQL, MySQL/MariaDB, SQLite, SQL Server, MongoDB, Redis and Cloudflare D1, saved locally, with an
  optional read-only flag. A name like `team/dev/app` puts the connection in a `team` folder in the sidebar.
- **Schema** on the right shows schemas, tables and views (SQL), databases and collections (MongoDB), databases and keys (Redis),
  with a filter. S3 connections support object listings and metadata.
- **Queries** live under each connection in the left sidebar. Opening, creating or running a query moves it and
  its connection and folder to the top of their lists. Each query keeps its own editor and database between
  sessions, with autocomplete for keywords, snippets (`sel` + Tab gives `select * from`), tables, columns (also after
  an alias, `c.`), Mongo collections, methods, fields and operators, and Redis commands.
- **Results grid**: typed column headers, sort by column, NULLs marked, JSON view for documents, copy as CSV or JSON.
  Large results scroll smoothly.
- **Edit data in the grid**: change cells, add and delete rows, then submit them in one go (one transaction on SQL
  databases).
- **Describe**: columns, indexes and constraints, or inferred fields and indexes for MongoDB.
- **Explain**, optionally with `analyze` (Postgres, MySQL and SQL Server roll the statement back).
- **History** of everything run, from the UI and from AI agents.
- **Dump and import**: dump a database to a file, import a dump file, or copy a database straight into another
  connection, e.g. dev into local (Postgres and MongoDB).
- **MCP server** to list and add connections, browse objects, describe, query and explain.
- **REST API** with docs at `/api`, the same one the UI uses.

## Desktop app (macOS and Windows)

Pichy DB is a desktop app. It runs its server inside the app, so it reaches whatever your computer reaches, VPN
included. It uses `127.0.0.1:7791` by default, picks a free port if needed and keeps its data in `~/Library/Application Support/altivola-db`
(macOS) or `%AppData%\altivola-db` (Windows). It checks for a new release when it starts and asks before it installs
one.

- **macOS (Apple Silicon):** download
  [altivola-db-macos-arm64.dmg](https://github.com/pinguincharming/pichy-db/releases/latest/download/altivola-db-macos-arm64.dmg)
  and drag the app to Applications. The app is ad hoc signed without Apple notarization.
  If macOS blocks it, check that it came from the official release before allowing it in Privacy & Security.
- **Windows (x64):** download
  [altivola-db-windows-x64-setup.exe](https://github.com/pinguincharming/pichy-db/releases/latest/download/altivola-db-windows-x64-setup.exe)
  and run it. The installer is unsigned. If SmartScreen warns, click **More info**, then **Run anyway**.

Dump, import and copy use `pg_dump`, `pg_restore` and `psql` from your machine. On macOS: `brew install libpq` (the
app also looks in Homebrew's libpq folder). On Windows: install PostgreSQL's command line tools and add their `bin`
folder to `PATH`.

MCP for the macOS app: `claude mcp add altivola-db -- "/Applications/Pichy DB.app/Contents/MacOS/node"
"/Applications/Pichy DB.app/Contents/Resources/server/altivola-db.js" mcp`. Before v0.4.1 the app was
`/Applications/altivola-db.app`, and an app updated in place keeps that path. On Windows, point at `node.exe` and
`server\altivola-db.js` in the folder the app was installed to. See [Use it with AI agents](#use-it-with-ai-agents-mcp)
for other clients.

### Coming from the Docker image

Older versions also shipped a Docker image, which is no longer published. To move its connections into the desktop
app on macOS, run `docker cp altivola-db:/data/connections.json ~/Library/Application\ Support/altivola-db/` (with the
app closed), then change `host.docker.internal` back to `localhost` in that file. On Windows, copy the file to
`%AppData%\altivola-db\` the same way.

### Build the desktop app from source

Install [Rust](https://rustup.rs) and the [development prerequisites](#development), then run

```sh
pnpm install && pnpm build
pnpm --filter @app/desktop build:app
```

The bundles land in `apps/desktop/src-tauri/target/release/bundle/`.

## Coming from slimdb

The connection file has the same format. Copy slimdb's file out of its container and import it with the
[command line](#command-line):

```sh
docker cp slimdb:/data/connections.json ./slimdb-connections.json
altivola-db conn import ./slimdb-connections.json
rm ./slimdb-connections.json   # it holds passwords
```

MongoDB dumps made by slimdb (`.mongo.gz`) import too.

## Connection URLs

| Database        | URL                                                                       |
| --------------- | ------------------------------------------------------------------------- |
| PostgreSQL      | `postgres://postgres:secret@localhost:5432/app`                           |
| MySQL / MariaDB | `mysql://root:secret@localhost:3306/app` (`mariadb://` works too)         |
| SQLite          | `sqlite:///absolute/path/app.db` or `sqlite:app.db` (the file must exist) |
| SQL Server      | `sqlserver://sa:secret@localhost:1433?database=app`                       |
| MongoDB         | `mongodb://localhost:27017/shop`                                          |
| Redis           | `redis://:secret@localhost:6379/0` (`rediss://` for TLS)                  |
| Cloudflare D1   | `d1://<api token>@<account id>/<database id>`                             |

- For S3 and Cloudflare R2, see [Connect to object storage](../README.md#connect-to-object-storage).
- Postgres `sslmode` works like it does in `psql`: `require` encrypts without checking the certificate.

## Workspace settings and activity

Use the gear below **Queries** to set the theme, editor font size, app zoom or default row limit. Set a request timeout
per connection and use **Edit connection** to change its read-only setting. A timeout stops the client's wait and
requests cancellation. It does not guarantee that a database has stopped or rolled back a statement.

**Query activity** summarizes retained local history by date range, connection and source (Desktop or MCP).
Rows and row-limit counts are available for newly recorded statements.

## Running queries

Click **New query** to find a connection by its project folder or database name, or click **+** beside a connection.
Use the query row menu to pin a query at the top of its connection or move it to **Archived**.
Archive keeps SQL and saved runs. Click an archived query to restore it, or use **Delete query** to remove it permanently.
The query row shows an active run, a failure, or the time of the latest run. Opening a query keeps its last run time.

In **Schema**, click a table to inspect its columns.
PostgreSQL resolves unqualified names using the connection's `search_path`, which normally includes `public`.
A preview opened from **Schema** uses the selected table's qualified name so it targets that exact table.
You can keep several tables expanded. Click a table again to collapse it.
Double-click to preview its rows. Double-click again to return to the same query and results. Use **Run** to refresh.
If you changed the SQL, Pichy DB keeps your edits and opens a separate preview.

Pichy DB names a query locally when you run it. It uses a leading comment like `-- Monthly revenue`
or a short description of the SQL. Unsupported statements fall back to a preview of the first line.
Double-click a sidebar query to rename it. A manual name stays until you clear it.
Use **Schema** on the right to look up columns without losing your current results.

Agents can pass an optional `title` (up to 96 characters) to the MCP `query` tool.
The title appears in **History**. Click an MCP entry to open its SQL and title in a separate editor without running it.

The results grid shows bars on the first suitable numeric column. Click the chart icon on another
column to move the bars, or click the active icon to hide them. Bars compare the rows returned by
your query. Negative values extend to the left of zero. Editing and exporting use the original values.
Click a column name to cycle through ascending, descending and original order.

Drag across cells or Shift-click the opposite corner to see a selection summary. Use Ctrl/Cmd + C
to copy the range. Hover a column heading to pin it to the left. **Chart** previews the first 40
returned rows in query order. **Insights** shows nulls, distinct values and distributions.
Both use the returned data before any pending edits.

Each open query has its own **Runs** timeline. The marks beside **Runs** open a recent run in the **Execution**
inspector. It shows the connection, database selection, duration, row counts and executed query alongside the result grid. Select a run to view its executed text and results,
or use **Restore query** to put that text and database selection back in the editor without executing.
**Compare** starts with the previous run. Pick another baseline with **From**. Rows match by a unique
primary key or ID when available. Choose a different unique column under **Match by** or use entire
rows to ignore ordering while counting duplicates. A changed value needs a stable matching key.

The timeline keeps the latest 10 runs in memory. Select **Save run** to keep a run's SQL and result preview
in local storage across restarts. Use **Remove saved run** to delete that local copy. Deleting the query
deletes all its saved runs. Only save previews you want to keep on this device.
Each run keeps up to 16 results, 128 columns and 500 rows per result, subject to a shared size limit.
The dialog flags partial results. Connection history remains separate.

| Shortcut                  | Action                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| Ctrl/Cmd + Plus / Minus   | Zoom the app in or out                                                                   |
| Ctrl/Cmd + 0              | Reset app zoom                                                                           |
| Ctrl/Cmd + R              | Reload the workspace. Query text and saved runs survive the reload.                      |
| Ctrl/Cmd + K              | Find a query, connection, loaded table or command                                        |
| Ctrl/Cmd + Enter          | Run the selection, or the block around the cursor (blocks are separated by a blank line) |
| Ctrl/Cmd + Shift + Enter  | Run the whole editor                                                                     |
| Tab                       | Accept the highlighted suggestion                                                        |
| Ctrl + Space              | Show suggestions                                                                         |
| Click a table             | Describe it                                                                              |
| Double-click a table      | Open a new query for up to 100 rows                                                      |
| Double-click a cell       | Edit it (editable results) or show the full value                                        |
| Tab / Shift+Tab (editing) | Save the cell and edit the next one                                                      |
| Delete                    | Mark the selected row for deletion                                                       |

The **Limit** selector defaults to 500 rows. For comparisons, the separate run preview limits above also apply.

### Editing data

A result is editable when its rows come from one table and include the table's primary key (for MongoDB: documents
from `find` with their `_id`). The status line then says _editable_. Double-click a cell to change it, use **+ Row**,
**− Row** and **NULL**, and **Submit** to save. Changes stay pending (highlighted) until you submit, and **Revert**
drops them. After a submit, only the statement behind the result runs again.

- SQL databases save all changes in one transaction. An update or delete that would hit more or less than exactly one
  row fails, and nothing is saved.
- MongoDB values are typed as JSON: `42`, `true`, `["a", "b"]`, `{"$date": "2026-01-01T00:00:00Z"}`. Text fields are
  edited without quotes. MongoDB has no transactions on a single server, so changes run in order and stop at the first
  failure.
- Read-only connections never show the edit buttons.

### MongoDB syntax

Pichy DB understands the common mongosh forms. It parses them, it does not run JavaScript, so variables and loops
are not supported.

```js
show dbs
show collections
use shop

db.orders.find({ status: "paid" }, { items: 0 }).sort({ at: -1 }).limit(20)
db.orders.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }])
db.orders.countDocuments({ at: { $gte: ISODate("2026-01-01") } })
db.orders.distinct("status")
db.orders.insertOne({ item: "coffee", qty: 2 })
db.orders.updateMany({ status: "new" }, { $set: { status: "paid" } })
db.orders.deleteOne({ _id: ObjectId("65a1b2c3d4e5f60718293a4b") })
db.orders.createIndex({ at: -1 }, { name: "at_desc" })
db.getCollection("order items").find()
db.runCommand({ dbStats: 1 })
```

Helpers: `ObjectId`, `ISODate`/`new Date`, `NumberLong`, `NumberInt`, `NumberDecimal`, `UUID`, and regular
expressions like `/^ab/i`.

### Redis

One command per line, quoted like a shell: `HGETALL user:42`, `SET greeting "hello world"`. Pick the database (`db0`,
`db1`, …) in the selector next to the connection name or by clicking it in the tree; double-clicking a key reads it
with the command for its type. Redis results are not editable in the grid; use commands.

### Cloudflare D1

D1 is SQLite on Cloudflare, reached through its HTTP API, so the query editor, tree, describe and grid edits work like
SQLite. Create an API token under My Profile > API Tokens with the account permission **D1: Edit** (or **D1: Read** for
a read-only connection). The account id is on the Workers overview page and the database id in `wrangler.jsonc` or the
D1 page. Each statement is one request; grid edits go out as one batch, which D1 runs as a transaction. D1 sends
numbers as JSON, so integers above 2^53 lose precision. Dump, import and copy are not available for D1.

### Dump, import and copy

Pick a Postgres or MongoDB connection and click **Dump / Import…**:

- **Dump to file** downloads the database into your browser's download folder: a pg_dump custom-format `.dump` for
  Postgres (`pg_restore` reads it too), a `.mongo.gz` for MongoDB.
- **Import file** loads such a file into the selected connection. For Postgres a plain `.sql` file works too; it runs
  as it is.
- **Copy to connection** copies straight into another connection of the same kind, for example from the shared dev
  database into the one on your machine.

| Mode                 | What it does                                                              |
| -------------------- | ------------------------------------------------------------------------- |
| Everything (default) | Schema and data. Matching tables are dropped and recreated in the target  |
| Schema only          | Tables, indexes, functions and so on, no rows                             |
| Data only            | Empties the tables that already exist in the target, then copies the rows |

- Postgres goes through `pg_dump | pg_restore` (owners and grants are left out). A missing target database is
  created. Limit the copy to some schemas with the Schemas field.
- MongoDB collections are copied with their indexes. Views are skipped.
- Statements the target cannot run, such as an extension it does not have, are reported as warnings and the copy goes
  on.
- A read-only connection is never a target. A target that is not on your machine must be confirmed by typing its name.

## Command line

```sh
altivola-db                                   # the web UI on http://127.0.0.1:7789
altivola-db conn add local-pg postgres://postgres:secret@localhost:5432/app
altivola-db conn add --read-only prod-replica postgres://readonly@replica:5432/app
altivola-db conn rename local-pg work/dev/app
altivola-db conn list
altivola-db conn import connections.json      # a slimdb or Pichy DB file
altivola-db dump dev/app                      # writes dev-app-<date>.dump here
altivola-db import dev-app-20261115-1304.dump local/app
altivola-db copy dev/app local/app            # everything
altivola-db copy --mode data --schema public dev/app local/app
altivola-db mcp                               # the MCP server on stdio
```

The desktop app does not put `altivola-db` on your `PATH`. Run it with the app's own Node, which uses the same
connections as the app:

```sh
alias altivola-db='"/Applications/Pichy DB.app/Contents/MacOS/node" "/Applications/Pichy DB.app/Contents/Resources/server/altivola-db.js"'
```

On Windows, use `node.exe` and `server\altivola-db.js` in the folder the app was installed to. From a clone of this
repo, `pnpm cli <command>` works too.

## Use it with AI agents (MCP)

| Tool               | What it does                                                                 |
| ------------------ | ---------------------------------------------------------------------------- |
| `list_connections` | Saved connections (names and kinds, never URLs or passwords)                 |
| `add_connection`   | Save a new connection after testing it                                       |
| `list_objects`     | Schemas and tables, or databases and collections                             |
| `describe`         | Columns, indexes, constraints, or inferred Mongo fields                      |
| `query`            | Run a query with an optional history title (100 rows by default, up to 1000) |
| `explain`          | Query plan, optionally with analyze                                          |

The MCP server is the app's own Node running `altivola-db.js mcp`. The paths below are for the macOS app; on Windows,
use `node.exe` and `server\altivola-db.js` in the folder the app was installed to.

**Claude Code:**

```sh
claude mcp add altivola-db -- "/Applications/Pichy DB.app/Contents/MacOS/node" \
  "/Applications/Pichy DB.app/Contents/Resources/server/altivola-db.js" mcp
```

**Claude Desktop, Cursor and other clients** (JSON config):

```json
{
  "mcpServers": {
    "altivola-db": {
      "command": "/Applications/Pichy DB.app/Contents/MacOS/node",
      "args": ["/Applications/Pichy DB.app/Contents/Resources/server/altivola-db.js", "mcp"]
    }
  }
}
```

> **Agents can write.** The `query` tool runs whatever it is given, including `UPDATE`, `DELETE` and `drop()`. Mark a
> connection read-only (in the UI or with `conn add --read-only`) for anything you do not want an agent to change. For a
> hard guarantee, connect with a database user that only has read access.

## Where things are stored

Connections and history live in your user config folder under `altivola-db/` (`~/Library/Application Support` on
macOS, `~/.config` on Linux, `%AppData%` on Windows), for the desktop app and the command line alike. Set
`ALTIVOLA_DB_HOME` to use another folder. Connection URLs, passwords included, are stored in plain text in
`connections.json` with file mode 0600.

## Security notes

- The server only answers requests for `localhost`/loopback hosts, which blocks DNS-rebinding attacks, and every API
  call needs a random token issued per run and put in the page, which blocks other websites from calling the API
  (CSRF).
- `altivola-db serve` refuses to listen on a non-loopback address.
- The read-only flag sets `default_transaction_read_only` on Postgres, a read-only session on MySQL, read-only mode on
  SQLite, and refuses writing statements on SQL Server, write methods on MongoDB and write commands on Redis. It guards
  against mistakes; it is not a security boundary.

## Development

Needs Node 24, pnpm (through corepack) and Docker (the integration tests start real databases in containers).

```sh
corepack enable
pnpm install
pnpm dev        # API on :7800, web on http://localhost:5173 (Vite, proxying /rpc, /api and /files)
pnpm test       # unit tests, plus integration tests on real databases started by testcontainers
pnpm build      # apps/api/dist/altivola-db.js with the web app next to it
pnpm cli conn list
```

Set `SKIP_SQLSERVER=1` to skip the SQL Server tests on a machine that cannot run its image.

Layout:

```
packages/core   drivers (one per database), saved connections and history, grid edits,
                dump/import/copy, SQL splitter, mongosh parser
packages/api    oRPC procedures the UI and the REST API share
apps/api        the server (Hono), CLI and MCP server, bundled into one file
apps/web        the UI (React, CodeMirror, shadcn/ui)
apps/desktop    the Tauri app: runs the server with a bundled Node and shows the UI
```

Issues and pull requests are welcome. See [CONTRIBUTING.md](../CONTRIBUTING.md).

## License

[MIT](../LICENSE)
