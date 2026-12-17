# Pichy DB

Pichy DB is a free desktop database client for Apple Silicon Macs and Windows x64. It runs locally and includes an MCP server for AI agents.

Open, pin or archive queries under their connections. Use **Schema** to browse database objects and **Execution** to see what ran alongside the result grid. Open **Query activity** to review local execution history by connection and source.

![Pichy DB showing orders by city with data bars, saved queries and the orders schema](docs/screenshot.png)

Use **Runs** to compare two results or restore earlier SQL without running it. Save a run to keep its preview across restarts. See the [guide](docs/guide.md#running-queries) for preview limits, query names and shortcuts.

Connect to PostgreSQL, MySQL/MariaDB, SQLite, SQL Server, MongoDB, Redis and Cloudflare D1. You can also [browse S3-compatible storage](#connect-to-object-storage).

## Download

|                           |                                                                                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **macOS** (Apple Silicon) | [**altivola-db-macos-arm64.dmg**](https://github.com/pinguincharming/pichy-db/releases/latest/download/altivola-db-macos-arm64.dmg)             |
| **Windows** (x64)         | [**altivola-db-windows-x64-setup.exe**](https://github.com/pinguincharming/pichy-db/releases/latest/download/altivola-db-windows-x64-setup.exe) |

The Mac app is ad hoc signed without Apple notarization. The Windows installer is unsigned. On first launch:

- **macOS:** drag the app to Applications, then open it. If macOS blocks the app, verify the download source before allowing it in Privacy & Security.
- **Windows:** if SmartScreen warns, click **More info**, then **Run anyway**.

On startup, the app checks for updates and asks before installing one. It verifies the update signature before installation.

Pichy DB was previously called altivola-db. The CLI, Windows app, data folder and download filenames still use `altivola-db`.

The first time you open it, **Try a sample database** adds a small SQLite library (authors, books, members and loans) with a query already running, so you can look around before connecting anything real.

## Use it with AI agents

With the macOS app installed:

```sh
claude mcp add altivola-db -- "/Applications/Pichy DB.app/Contents/MacOS/node" \
  "/Applications/Pichy DB.app/Contents/Resources/server/altivola-db.js" mcp
```

An app installed before v0.4.1 and updated in place keeps the path `/Applications/altivola-db.app`.

For Windows and other clients, see the [guide](docs/guide.md#use-it-with-ai-agents-mcp).

## Connect to object storage

Add one connection per bucket. For Amazon S3, use
`s3://<access-key>:<secret-key>@<bucket>?region=<region>`. URL-encode the
credentials, and add `sessionToken` for temporary credentials. For an
S3-compatible service, add `endpoint` with its S3 API URL. Cloudflare R2
uses region `auto`.

Select **Objects** to browse the bucket. Use `LIST photos/` to limit the
list to a prefix, or `HEAD photos/banner.jpg` to inspect its metadata.
The connection supports listing and metadata only. Grant bucket-list and
object-read permissions to its credentials.

## More

Connection URLs, shortcuts, dump and import, the CLI, MCP setup for the desktop app and development:
see the [guide](docs/guide.md).

[MIT](LICENSE)
