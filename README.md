# Pichy DB

Pichy DB (formerly altivola-db) by Pinguin Charming. Since v0.4.1 the macOS app is called **Pichy DB**; the command, the Windows app and the download files still use `altivola-db`.

A light database client that runs on your own computer. One app for **PostgreSQL**, **MySQL/MariaDB**, **SQLite**,
**SQL Server**, **MongoDB**, **Redis** and **Cloudflare D1**, and **S3-compatible object storage**, plus an MCP server so AI agents can query your databases.

Keep queries grouped by connection, compare recent runs, and inspect results with charts, column profiles and inline data bars.
The [guide](docs/guide.md) covers query naming, shortcuts and how long run previews stay in memory.

![Pichy DB with a query and its results on the sample library](docs/screenshot.png)

## Download

|                           |                                                                                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **macOS** (Apple Silicon) | [**altivola-db-macos-arm64.dmg**](https://github.com/pinguincharming/pichy-db/releases/latest/download/altivola-db-macos-arm64.dmg)             |
| **Windows** (x64)         | [**altivola-db-windows-x64-setup.exe**](https://github.com/pinguincharming/pichy-db/releases/latest/download/altivola-db-windows-x64-setup.exe) |

The Mac app is ad hoc signed without Apple notarization. The Windows installer is unsigned. On first launch:

- **macOS:** drag the app to Applications, then right-click it and pick **Open**.
- **Windows:** if SmartScreen warns, click **More info**, then **Run anyway**.

After that the app updates itself.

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
