import { Database, FlaskConical } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { api, message } from '@/lib/api'
import { loadConnections, loadTree, newTab, runQuery, toggleExpanded } from '@/lib/state'

/** What the workspace shows before there is a single connection: a way in, or a sample to look around first. */
export function Welcome({ onAdd }: { onAdd: () => void }) {
  const [busy, setBusy] = useState(false)

  async function trySample() {
    setBusy(true)
    try {
      const { connection, query } = await api.connections.sample()
      await loadConnections()
      const tab = newTab(connection, query)
      toggleExpanded(`c:${connection.id}`, true)
      void loadTree(connection)
      void runQuery(tab, query)
    } catch (e) {
      toast.error(message(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid h-full place-items-center p-6">
      <div className="w-full max-w-md rounded-xl border bg-card p-8 text-center shadow-xs">
        <span
          aria-hidden
          className="mx-auto grid size-11 place-items-center rounded-xl bg-highlight text-2xl font-semibold text-highlight-foreground"
        >
          a
        </span>
        <h1 className="mt-5 text-xl font-semibold">Welcome to altivola-db</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Look at your databases, run queries and let an AI agent help, all from this computer. Your connections stay
          here.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Button variant="highlight" size="lg" onClick={() => void trySample()} disabled={busy}>
            <FlaskConical /> {busy ? 'Setting up the sample...' : 'Try a sample database'}
          </Button>
          <Button variant="outline" size="lg" onClick={onAdd} disabled={busy}>
            <Database /> Add a connection
          </Button>
        </div>
        <p className="mt-5 text-xs text-muted-foreground">
          PostgreSQL, MySQL, MariaDB, SQLite, SQL Server, MongoDB, Redis, Cloudflare D1 and S3.
        </p>
      </div>
    </div>
  )
}
