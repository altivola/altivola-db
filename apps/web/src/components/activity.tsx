import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { api, message } from '@/lib/api'
import { useApp } from '@/lib/state'

const ranges = [
  [1, 'Past 24h'],
  [7, '7 days'],
  [30, '30 days'],
  [90, '90 days'],
] as const
const metrics = [
  ['runs', 'Runs'],
  ['ms', 'Duration'],
  ['rows', 'Rows'],
] as const
type Metric = (typeof metrics)[number][0]
type Entry = Awaited<ReturnType<typeof api.activity>>[number]
const hour = 3_600_000
const day = hour * 24
const control = 'min-w-0 rounded-lg border bg-background px-2 py-1.5 text-xs'

function totals(entries: Entry[]) {
  return entries.reduce(
    (out, entry) => {
      out.runs += 1
      out.ms += entry.ms
      out.errors += Number(entry.failed)
      out.rows += entry.rows ?? 0
      out.rowData += Number(entry.rows !== undefined)
      out.limited += Number(entry.truncated === true)
      return out
    },
    { runs: 0, ms: 0, errors: 0, rows: 0, rowData: 0, limited: 0 },
  )
}

function duration(ms: number) {
  if (ms < 1000) return `${ms.toLocaleString()} ms`
  return `${(ms / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} s`
}

export function Activity({ onClose }: { onClose: () => void }) {
  const [range, setRange] = useState<number>(30)
  const [metric, setMetric] = useState<Metric>('runs')
  const [connection, setConnection] = useState('')
  const [source, setSource] = useState('')
  const [now, setNow] = useState(Date.now)
  const connections = useApp((s) => s.conns)
  const history = useQuery({ queryKey: ['activity'], queryFn: () => api.activity({}), staleTime: 0 })
  const names = new Map(connections.map((c) => [c.id, c.name]))
  const entries = (history.data ?? []).filter(
    (entry) =>
      (!connection || entry.connId === connection) &&
      (!source || entry.source === source) &&
      Date.parse(entry.at) >= now - range * day,
  )
  const summary = totals(entries)
  const byConnection = new Map<string, Entry[]>()
  const interval = range === 1 ? hour : day
  const buckets = Array.from({ length: range === 1 ? 24 : range }, () => 0)
  for (const entry of entries) {
    const group = byConnection.get(entry.connId) ?? []
    group.push(entry)
    byConnection.set(entry.connId, group)
    const age = Math.max(0, Math.floor((now - Date.parse(entry.at)) / interval))
    const index = buckets.length - 1 - age
    if (index >= 0) buckets[index] = (buckets[index] ?? 0) + (metric === 'runs' ? 1 : (entry[metric] ?? 0))
  }
  const maximum = Math.max(1, ...buckets)
  const breakdown = [...byConnection]
    .map(([id, group]) => ({ id, ...totals(group) }))
    .sort((a, b) => b[metric] - a[metric])
  const format = (value: number) => (metric === 'ms' ? duration(value) : value.toLocaleString())
  const chartLabel = `${metrics.find(([key]) => key === metric)?.[1]} over time`

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(var(--workspace-height)*0.88)] overflow-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Query activity</DialogTitle>
          <DialogDescription>Based on query history retained on this device.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className={control}
            aria-label="Filter by connection"
            value={connection}
            onChange={(e) => setConnection(e.target.value)}
          >
            <option value="">All connections</option>
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            className={control}
            aria-label="Filter by source"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            <option value="">All sources</option>
            <option value="ui">Desktop</option>
            <option value="mcp">MCP</option>
          </select>
          <div className="ml-auto flex flex-wrap gap-0.5 rounded-lg bg-muted p-0.5">
            {ranges.map(([value, label]) => (
              <Button
                key={value}
                size="xs"
                variant={range === value ? 'secondary' : 'ghost'}
                aria-pressed={range === value}
                onClick={() => setRange(value)}
              >
                {label}
              </Button>
            ))}
          </div>
          <Button
            size="icon-xs"
            variant="ghost"
            title="Refresh activity"
            aria-label="Refresh activity"
            disabled={history.isFetching}
            onClick={() => {
              setNow(Date.now())
              void history.refetch()
            }}
          >
            <RefreshCw />
          </Button>
        </div>
        {history.isPending && <p className="text-sm text-muted-foreground">Loading activity…</p>}
        {history.error && <p className="text-sm text-destructive">{message(history.error)}</p>}
        {history.isSuccess && entries.length === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">No executions in this range.</p>
        )}
        {entries.length > 0 && (
          <>
            <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-4 sm:grid-cols-5">
              {[
                ['Runs', summary.runs.toLocaleString()],
                ['Total duration', duration(summary.ms)],
                ['Recorded rows', summary.rowData ? summary.rows.toLocaleString() : '—'],
                ['Errors', summary.errors.toLocaleString()],
                ['Limited runs', summary.rowData ? summary.limited.toLocaleString() : '—'],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <section className="min-w-0 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-semibold">{chartLabel}</h3>
                <div className="flex gap-0.5 rounded-lg bg-muted p-0.5">
                  {metrics.map(([key, label]) => (
                    <Button
                      key={key}
                      size="xs"
                      variant={key === metric ? 'secondary' : 'ghost'}
                      aria-pressed={key === metric}
                      onClick={() => setMetric(key)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
              {metric === 'rows' && !summary.rowData ? (
                <p className="py-8 text-sm text-muted-foreground">Row counts will appear as new queries run.</p>
              ) : (
                <>
                  <div
                    className="flex h-36 items-end gap-px border-b border-border px-1"
                    aria-label={chartLabel}
                    role="img"
                  >
                    {buckets.map((value, index) => {
                      const end = now - (buckets.length - 1 - index) * interval
                      const title = `${new Date(end - interval).toLocaleString()} – ${new Date(end).toLocaleString()}: ${format(value)}`
                      return (
                        <div
                          key={index}
                          title={title}
                          style={{ height: `${(value / maximum) * 100}%` }}
                          className={cn(
                            'min-w-0 flex-1 rounded-t-sm bg-primary/60 hover:bg-primary',
                            value === 0 && 'min-h-px bg-border',
                          )}
                        />
                      )
                    })}
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{new Date(now - range * day).toLocaleDateString()}</span>
                    <span>Now</span>
                  </div>
                </>
              )}
            </section>
            <section className="min-w-0 space-y-2 overflow-auto">
              <h3 className="font-display text-lg font-semibold">By connection</h3>
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead className="text-muted-foreground">
                  <tr>
                    <th>Connection</th>
                    <th className="text-right">Runs</th>
                    <th className="text-right">Duration</th>
                    <th className="text-right">Rows</th>
                    <th className="text-right">Errors</th>
                  </tr>
                </thead>
                <tbody>
                  {breakdown.map((row) => (
                    <tr key={row.id} className="border-t">
                      <th scope="row" className="py-2 pr-2 font-medium">
                        {names.get(row.id) ?? 'Removed connection'}
                      </th>
                      <td className="text-right tabular-nums">{row.runs.toLocaleString()}</td>
                      <td className="text-right tabular-nums">{duration(row.ms)}</td>
                      <td className="text-right tabular-nums">{row.rowData ? row.rows.toLocaleString() : '—'}</td>
                      <td className="text-right tabular-nums">{row.errors.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {summary.rowData < summary.runs && (
                <p className="text-xs text-muted-foreground">
                  Older history entries have no row counts or row-limit data.
                </p>
              )}
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
