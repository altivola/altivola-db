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
const control = 'min-w-0 rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground'
const segmented =
  'h-8 rounded-md px-2.5 text-xs text-muted-foreground hover:text-foreground aria-pressed:bg-highlight aria-pressed:text-highlight-foreground aria-pressed:hover:bg-highlight aria-pressed:hover:text-highlight-foreground sm:text-sm'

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

  const compactDate = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const showBaseline = history.isSuccess && entries.length > 0 && (metric !== 'rows' || summary.rowData > 0)
  const chartMessage = history.isPending
    ? 'Loading activity…'
    : history.error
      ? message(history.error)
      : entries.length === 0
        ? 'No executions in this range.'
        : 'Row counts will appear as new queries run.'

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[calc(var(--workspace-height)*0.9)] min-h-0 flex-col gap-0 overflow-hidden rounded-2xl border-input bg-background p-0 sm:max-w-[min(82%,96rem)]">
        <header className="shrink-0 space-y-4 border-b border-input px-4 pt-5 pb-4 sm:px-7">
          <DialogHeader className="gap-1 pr-8 text-left">
            <DialogTitle className="text-2xl">Query activity</DialogTitle>
            <DialogDescription>Based on query history retained on this device.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <select
              className={cn(control, 'w-40 sm:w-52')}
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
              className={cn(control, 'w-28')}
              aria-label="Filter by source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="">All sources</option>
              <option value="ui">Desktop</option>
              <option value="mcp">MCP</option>
            </select>
            <div className="flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5 sm:ml-auto">
              {ranges.map(([value, label]) => (
                <Button
                  key={value}
                  size="xs"
                  variant="ghost"
                  className={segmented}
                  aria-pressed={range === value}
                  onClick={() => setRange(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <Button
              size="icon-sm"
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
        </header>
        <div className="min-h-0 flex-1 space-y-6 overflow-auto px-4 pt-5 pb-7 [scrollbar-gutter:stable] sm:px-7">
          <dl className="grid grid-cols-2 gap-x-5 gap-y-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-5 sm:p-5">
            {[
              ['Runs', summary.runs.toLocaleString()],
              ['Total duration', duration(summary.ms)],
              ['Recorded rows', summary.rowData ? summary.rows.toLocaleString() : '—'],
              ['Errors', summary.errors.toLocaleString()],
              ['Limited runs', summary.rowData ? summary.limited.toLocaleString() : '—'],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</dt>
                <dd
                  className={cn(
                    'mt-1 min-h-8 text-2xl font-semibold leading-tight tabular-nums sm:text-[28px]',
                    label === 'Errors' && summary.errors > 0 && 'text-destructive',
                  )}
                >
                  {history.isSuccess ? value : '—'}
                </dd>
              </div>
            ))}
          </dl>
          <section className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-xl font-semibold">{chartLabel}</h3>
              <div className="flex gap-0.5 rounded-lg border border-border bg-background p-0.5">
                {metrics.map(([key, label]) => (
                  <Button
                    key={key}
                    size="xs"
                    variant="ghost"
                    className={segmented}
                    aria-pressed={key === metric}
                    onClick={() => setMetric(key)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-x-3">
              <div
                aria-hidden="true"
                className="flex h-48 flex-col justify-between text-right text-xs tabular-nums text-muted-foreground sm:h-64"
              >
                {showBaseline && (
                  <>
                    <span>{format(maximum)}</span>
                    <span>{maximum > 1 ? format(maximum / 2) : ' '}</span>
                    <span>0</span>
                  </>
                )}
              </div>
              <div
                className="relative flex h-48 items-end gap-0.5 border-b border-border sm:h-64 sm:gap-1"
                role="img"
                aria-label={showBaseline ? chartLabel : chartMessage}
              >
                {showBaseline ? (
                  <>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 border-t border-border"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-border"
                    />
                    {buckets.map((value, index) => {
                      const end = now - (buckets.length - 1 - index) * interval
                      const title = `${new Date(end - interval).toLocaleString()} – ${new Date(end).toLocaleString()}: ${format(value)}`
                      return (
                        <div
                          key={index}
                          title={title}
                          className="relative flex h-full min-w-0 flex-1 items-end justify-center"
                        >
                          {value > 0 && (
                            <div
                              style={{ height: `${(value / maximum) * 100}%` }}
                              className="w-full max-w-7 rounded-t-sm bg-primary"
                            />
                          )}
                        </div>
                      )
                    })}
                  </>
                ) : (
                  <p
                    className={cn(
                      'grid h-full w-full place-items-center px-2 text-center text-sm text-muted-foreground',
                      history.error && 'text-destructive',
                    )}
                  >
                    {chartMessage}
                  </p>
                )}
              </div>
              <div className="col-start-2 mt-2 grid grid-cols-3 text-xs text-muted-foreground">
                <span>{compactDate(now - range * day)}</span>
                <span className="text-center">{range > 1 ? compactDate(now - (range * day) / 2) : ''}</span>
                <span className="text-right">Now</span>
              </div>
            </div>
          </section>
          <section className="min-w-0 space-y-2">
            <h3 className="font-display text-xl font-semibold">By connection</h3>
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[480px] table-fixed text-left text-sm">
                <thead className="bg-muted text-foreground">
                  <tr>
                    <th className="w-[44%] px-4 py-2.5 font-medium">Connection</th>
                    <th className="px-3 text-right font-medium">Runs</th>
                    <th className="px-3 text-right font-medium">Duration</th>
                    <th className="px-3 text-right font-medium">Rows</th>
                    <th className="px-4 text-right font-medium">Errors</th>
                  </tr>
                </thead>
                <tbody>
                  {breakdown.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-4 text-muted-foreground">
                        No connections to show.
                      </td>
                    </tr>
                  )}
                  {breakdown.map((row) => (
                    <tr key={row.id} className="border-t border-border">
                      <th scope="row" className="break-all px-4 py-2.5 font-medium">
                        {names.get(row.id) ?? 'Removed connection'}
                      </th>
                      <td className="px-3 text-right tabular-nums">{row.runs.toLocaleString()}</td>
                      <td className="px-3 text-right tabular-nums">{duration(row.ms)}</td>
                      <td className="px-3 text-right tabular-nums">{row.rowData ? row.rows.toLocaleString() : '—'}</td>
                      <td className={cn('px-4 text-right tabular-nums', row.errors > 0 && 'text-destructive')}>
                        {row.errors.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {summary.rowData < summary.runs && (
              <p className="text-xs text-muted-foreground">
                Older history entries have no row counts or row-limit data.
              </p>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
