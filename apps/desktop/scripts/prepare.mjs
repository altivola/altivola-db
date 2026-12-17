// Puts what the desktop app runs next to src-tauri: the Node binary (as the
// sidecar, named with the Rust target) and the built server with its web UI.
// Run `pnpm build` at the repo root first.
import { execFileSync } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const tauri = join(here, '..', 'src-tauri')
const dist = join(here, '..', '..', 'api', 'dist')

if (!existsSync(join(dist, 'pichy-db.js'))) {
  throw new Error('apps/api/dist/pichy-db.js is missing: run `pnpm build` at the repo root first')
}

const host = execFileSync('rustc', ['-vV'], { encoding: 'utf8' }).match(/^host: (.+)$/m)?.[1]
if (!host) throw new Error('could not read the Rust target from `rustc -vV`')
const ext = process.platform === 'win32' ? '.exe' : ''

mkdirSync(join(tauri, 'binaries'), { recursive: true })
const node = join(tauri, 'binaries', `node-${host}${ext}`)
copyFileSync(process.execPath, node)
chmodSync(node, 0o755)

const server = join(tauri, 'server')
rmSync(server, { recursive: true, force: true })
mkdirSync(server, { recursive: true })
for (const file of ['pichy-db.js', 'altivola-db.js']) {
  copyFileSync(join(dist, file), join(server, file))
}
cpSync(join(dist, 'web'), join(server, 'web'), { recursive: true })

console.info(`sidecar ready: Node ${process.version} for ${host}, server from apps/api/dist`)
