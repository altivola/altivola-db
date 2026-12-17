import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Conn } from '@/lib/api'
import { activeTab, inspectRun, setRightPane, showExplorer, timelineRuns, useApp } from '@/lib/state'
import { Schema } from './sidebar'

export function Inspector({ conn }: { conn: Conn }) {
  const pane = useApp((s) => s.rightPane)
  return (
    <aside
      aria-label="Inspector"
      className="flex h-full w-[304px] shrink-0 flex-col gap-3 rounded-[19px] bg-card p-3 shadow-xs @max-[1180px]:absolute @max-[1180px]:right-0 @max-[1180px]:z-20 @max-[1180px]:shadow-xl"
    >
      <div className="flex items-center gap-1 border-b pb-2">
        <Button
          size="xs"
          variant={pane === 'schema' ? 'secondary' : 'ghost'}
          aria-pressed={pane === 'schema'}
          onClick={() => setRightPane('schema')}
        >
          Schema
        </Button>
        <Button
          size="xs"
          variant={pane === 'execution' ? 'secondary' : 'ghost'}
          aria-pressed={pane === 'execution'}
          onClick={() => setRightPane('execution')}
        >
          Execution
        </Button>
        <Button
          className="ml-auto"
          size="icon-xs"
          variant="ghost"
          aria-label="Close inspector"
          onClick={() => showExplorer(false)}
        >
          <X />
        </Button>
      </div>
      {pane === 'schema' ? <Schema key={conn.id} conn={conn} /> : <Execution conn={conn} />}
    </aside>
  )
}

function Execution({ conn }: { conn: Conn }) {
  const tab = useApp(activeTab)
  const selection = useApp((s) => s.inspectedRun)
  const runs = tab ? timelineRuns(tab) : []
  const run =
    (tab && selection?.tabId === tab.id ? runs.find((r) => r.number === selection.number) : undefined) ?? runs[0]
  if (!tab || !run)
    return (
      <p className="px-1 text-xs text-muted-foreground">
        {tab?.running ? 'Query running…' : 'Run a query to inspect its execution.'}
      </p>
    )

  const error = run.error ?? run.results.find((result) => result.error)?.error
  const rows = run.rows ?? run.results.reduce((sum, result) => sum + result.total, 0)
  const limited = run.limited ?? false

  return (
    <div className="min-h-0 space-y-3 overflow-auto px-1 text-xs">
      <select
        className="w-full rounded-md border bg-background px-2 py-1.5"
        aria-label="Execution run"
        value={run.number}
        onChange={(e) => inspectRun(tab.id, Number(e.target.value))}
      >
        {runs.map((r) => (
          <option key={r.number} value={r.number}>
            #{r.number} · {r.mode} · {new Date(r.at).toLocaleTimeString()}
          </option>
        ))}
      </select>
      {tab.running && <p className="text-muted-foreground">Query running…</p>}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2">
        <dt className="text-muted-foreground">Connection</dt>
        <dd className="break-all">{conn.name}</dd>
        {run.database && (
          <>
            <dt className="text-muted-foreground">Database</dt>
            <dd className="break-all">{run.database}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Duration</dt>
        <dd>{run.ms.toLocaleString()} ms</dd>
        <dt className="text-muted-foreground">Rows returned</dt>
        <dd>
          {run.rows === undefined && run.total > run.results.length ? '≥ ' : ''}
          {rows.toLocaleString()}
        </dd>
        {typeof run.affected === 'number' && run.affected > 0 && (
          <>
            <dt className="text-muted-foreground">Rows affected</dt>
            <dd>{run.affected.toLocaleString()}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Completed</dt>
        <dd>{new Date(run.at).toLocaleString()}</dd>
      </dl>
      {limited && <p className="rounded-md bg-muted p-2">At least one result reached the row limit.</p>}
      {error && <p className="break-words rounded-md bg-muted p-2 text-destructive">{error}</p>}
      <div>
        <h3 className="mb-1 font-medium">Executed query</h3>
        <pre className="select-text break-all whitespace-pre-wrap rounded-md bg-muted p-2 font-mono">{run.sql}</pre>
        {run.clipped && <p className="mt-1 text-muted-foreground">The saved SQL preview was shortened.</p>}
      </div>
    </div>
  )
}
