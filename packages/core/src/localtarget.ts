import { isIP } from 'node:net'
import type { Conn } from './types.ts'

/**
 * Whether the connection points at this machine, so the UI and CLI can ask
 * for confirmation before overwriting anything else.
 */
export function isLocalTarget(c: Pick<Conn, 'url' | 'kind'>): boolean {
  if (c.kind === 'sqlite') return true
  const m = /^[a-z+]+:\/\/(?:[^@/?]*@)?([^/?]*)/i.exec(c.url)
  if (!m) return false
  const hosts = m[1] ? m[1].split(',') : ['localhost'] // unix socket or the driver default
  return hosts.every((h) => {
    let host = h
    if (host.startsWith('[')) host = host.slice(1, host.indexOf(']'))
    else if (host.includes(':')) host = host.slice(0, host.lastIndexOf(':'))
    host = host.toLowerCase()
    if (host === '' || host === 'localhost' || host === 'host.docker.internal') return true
    if (isIP(host) === 4) return host.startsWith('127.')
    return host === '::1'
  })
}
