# Upgrade Pichy DB

The app checks for signed updates at startup. Keep your existing installation and accept the update when it is offered.

- Saved connections and history in an existing Altivola-era data directory keep using that directory. New installs use `pichy-db` under the user config folder. `PICHY_DB_HOME` overrides the directory for a custom setup. The old environment variable is still accepted.
- Existing MCP configurations keep working through the compatibility script in the app bundle. For new configurations use `pichy-db` and `server/pichy-db.js` as shown in the [guide](guide.md#use-it-with-ai-agents-mcp). Installations from before v0.4.1 may still be at `/Applications/altivola-db.app`.
- The Windows installer retains the original installation identity for in-place upgrades. Both installer filename formats resolve on GitHub.
- Browser storage keys and the app bundle identifier stay stable so your workspace and saved runs carry over.

## Import from the old Docker image

With the desktop app closed, copy the old container's `connections.json` to a temporary private file, then import it using the [Pichy DB CLI](guide.md#command-line).

```sh
docker cp altivola-db:/data/connections.json ./old-connections.json
pichy-db conn import ./old-connections.json
```

If a connection uses `host.docker.internal` to reach a database on your own machine, change the hostname to `localhost` in Pichy DB. Remove the temporary file when finished since it can contain passwords.
