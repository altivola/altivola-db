import { Bookmark, GitCompare, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { compareRows, keyOptions, type Run, type Snapshot } from '@/lib/analysis'
import { inspectRun, type QTab, queryTitle, timelineRuns, toggleSavedRun, updateTab } from '@/lib/state'
import { editor } from './editor'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog'

const select = 'rounded-lg bg-muted px-2 py-1.5 text-xs'
const cell = 'max-w-64 truncate border-b px-3 py-2 text-left font-mono text-xs'
const time = (r: Run) => new Date(r.at).toLocaleTimeString()
function Sql({ run, other, older = false }: { run: Run; other?: Run; older?: boolean }) {
  const lines = run.sql.split('\n')
  const compared = other?.sql.split('\n')

  return (
    <section className="min-w-0 rounded-xl bg-muted p-3">
      <div className="mb-2 text-xs text-muted-foreground">
        #{run.number} · {run.mode} · {time(run)} · {run.ms} ms {run.database && ` · ${run.database}`}
      </div>
      <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-all text-xs">
        {compared && lines.length <= 500
          ? lines.map((line, i) => (
              <span
                key={i}
                className={line === compared[i] ? undefined : older ? 'bg-rose-400/20' : 'bg-emerald-400/20'}
              >
                {line}
                {i < lines.length - 1 ? '\n' : ''}
              </span>
            ))
          : run.sql}
        {run.clipped ? '…' : ''}
      </pre>
    </section>
  )
}

function Comparison({ a, b }: { a: Snapshot; b: Snapshot }) {
  const options = keyOptions(a, b)
  const primary = JSON.stringify(a.keys) === JSON.stringify(b.keys) ? a.keys.join(',') : ''
  const initial =
    options.find((k) => k.join(',') === primary) ??
    options.find((k) => k.length === 1 && a.columns[k[0] ?? -1]?.toLowerCase() === 'id')
  const [key, setKey] = useState(initial?.join(',') ?? '')
  if (a.error || b.error || !a.columns.length || !b.columns.length)
    return <p>Compare two successful row results. Open each run separately to inspect messages or errors.</p>
  if (JSON.stringify(a.columns) !== JSON.stringify(b.columns))
    return <p>Columns differ. Choose results with the same column names and order.</p>
  const changes = compareRows(a, b, key ? key.split(',').map(Number) : [])
  const added = changes.filter((c) => !c.before).length
  const removed = changes.filter((c) => !c.after).length
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label>
          Match by{' '}
          <select className={select} value={key} onChange={(e) => setKey(e.target.value)}>
            <option value="">Entire row</option>
            {options.map((k) => (
              <option key={k.join(',')} value={k.join(',')}>
                {k.map((i) => a.columns[i]).join(' + ')}
              </option>
            ))}
          </select>
        </label>
        <span className="text-emerald-700 dark:text-emerald-300">+{added} added</span>
        <span className="text-rose-700 dark:text-rose-300">−{removed} removed</span>
        <span>{changes.length - added - removed} changed</span>
      </div>
      {!key && (
        <p className="text-xs text-muted-foreground">
          Full rows are matched regardless of order. Choose a unique key to see individual value changes.
        </p>
      )}
      {(a.partial || b.partial) && (
        <p className="text-xs text-orange-700 dark:text-orange-300">
          Partial comparison of {a.rows.length} and {b.rows.length} captured rows. Missing rows may fall outside the
          preview.
        </p>
      )}
      {!changes.length ? (
        <p className="p-5 text-center text-muted-foreground">No differences in the captured rows.</p>
      ) : (
        <div className="max-h-72 overflow-auto">
          <table className="min-w-full">
            <thead className="sticky top-0 bg-muted">
              <tr>
                <th className={cell}>Change</th>
                {a.columns.map((c, i) => (
                  <th key={i} className={cell}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {changes.map(({ before, after }, i) => (
                <tr key={i}>
                  <td className={cell}>{!before ? 'Added' : !after ? 'Removed' : 'Changed'}</td>
                  {a.columns.map((_, j) => {
                    const old = String(before?.[j] ?? 'NULL'),
                      value = String(after?.[j] ?? 'NULL')
                    const changed = before && after && before[j] !== after[j]
                    return (
                      <td key={j} title={changed ? `${old} → ${value}` : after ? value : old} className={cell}>
                        {(!after || changed) && <del className="text-rose-700 dark:text-rose-300">{old}</del>}
                        {changed && ' → '}
                        {after && (
                          <span className={!before || changed ? 'text-emerald-700 dark:text-emerald-300' : ''}>
                            {value}
                          </span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export function Runs({ tab, onClose }: { tab: QTab; onClose: () => void }) {
  const runs = timelineRuns(tab)
  const [selected, setSelected] = useState(runs[0]?.number)
  const [base, setBase] = useState<number>()
  const [index, setIndex] = useState(0)
  const run = runs.find((r) => r.number === selected) ?? runs[0]
  const prior = runs.find((r) => r.number === base && r !== run)
  const saved = tab.savedRuns?.some((r) => r.number === run?.number) ?? false
  const result = run?.results[index],
    old = prior?.results[index]
  function restore() {
    const view = editor.view
    if (!run || !view || run.clipped) return
    if (
      ((view.state.doc.length && view.state.doc.toString() !== run.sql) || tab.db !== run.database) &&
      !confirm('Restore the query and its database selection? This replaces the editor text without executing it.')
    )
      return
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: run.sql }, selection: { anchor: 0 } })
    updateTab(tab.id, { text: run.sql, db: run.database })
    toast(`Restored #${run.number} without executing.`)
    onClose()
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(var(--workspace-height)*0.88)] overflow-auto rounded-2xl sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Runs · {queryTitle(tab)}</DialogTitle>
          <DialogDescription>
            Save a run to keep its SQL and result preview on this device after a restart. Closing the query deletes its
            saved runs.
          </DialogDescription>
        </DialogHeader>
        {!run ? (
          <p>Run this query to start a timeline.</p>
        ) : (
          <div className="grid min-w-0 grid-cols-[165px_minmax(0,1fr)] gap-4">
            <div className="space-y-1">
              {runs.map((r) => (
                <button
                  type="button"
                  key={r.number}
                  aria-pressed={run === r}
                  className="block w-full rounded-xl p-2 text-left text-xs hover:bg-muted aria-pressed:bg-highlight aria-pressed:text-highlight-foreground"
                  onClick={() => {
                    setSelected(r.number)
                    setBase(undefined)
                    setIndex(0)
                  }}
                >
                  <strong>#{r.number}</strong> · {time(r)}
                  {tab.savedRuns?.some((s) => s.number === r.number) && <span className="ml-1">· Saved</span>}
                  <div className="mt-1 opacity-75">
                    {r.results.some((s) => s.error) ? 'Failed' : r.mode} · {r.ms} ms
                  </div>
                </button>
              ))}
            </div>
            <div className="flex min-w-0 flex-col gap-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    toggleSavedRun(tab.id, run)
                    setIndex(0)
                  }}
                >
                  <Bookmark />
                  {saved ? 'Remove saved run' : 'Save run'}
                </Button>
                {runs.length > 1 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setBase(prior ? undefined : (runs[runs.indexOf(run) + 1] ?? runs.find((r) => r !== run))?.number)
                      setIndex(0)
                    }}
                  >
                    <GitCompare />
                    {prior ? 'End comparison' : 'Compare'}
                  </Button>
                )}
                {prior && (
                  <label className="text-xs">
                    From{' '}
                    <select className={select} value={prior.number} onChange={(e) => setBase(Number(e.target.value))}>
                      {runs
                        .filter((r) => r !== run)
                        .map((r) => (
                          <option key={r.number} value={r.number}>
                            #{r.number}
                          </option>
                        ))}
                    </select>{' '}
                    → #{run.number}
                  </label>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    inspectRun(tab.id, run.number)
                    onClose()
                  }}
                >
                  Inspect run
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto"
                  disabled={run.clipped || tab.running}
                  onClick={restore}
                >
                  <RotateCcw />
                  Restore query
                </Button>
              </div>
              <div className={prior ? 'grid grid-cols-2 gap-2' : ''}>
                {prior && <Sql run={prior} other={run} older />}
                <Sql run={run} other={prior} />
              </div>
              {run.total > run.results.length && <p>Only the first {run.results.length} results were captured.</p>}
              {run.clipped && <p>SQL preview was shortened. Restore is disabled.</p>}
              {run.total > 1 && (
                <label>
                  Result{' '}
                  <select className={select} value={index} onChange={(e) => setIndex(Number(e.target.value))}>
                    {run.results.map((_, i) => (
                      <option key={i} value={i}>
                        #{i + 1}
                      </option>
                    ))}
                  </select>{' '}
                  of {run.total}
                </label>
              )}
              {prior ? (
                old && result ? (
                  <Comparison key={`${prior.number}-${run.number}-${index}`} a={old} b={result} />
                ) : (
                  <p>No matching statement in this run.</p>
                )
              ) : (
                result && (
                  <>
                    <p className="text-xs text-muted-foreground">
                      {result.error || result.message || `${result.total} rows`}
                      {result.partial && ` · Partial preview (${result.rows.length} rows)`}
                    </p>
                    {!!result.columns.length && (
                      <div className="max-h-72 overflow-auto">
                        <table className="min-w-full">
                          <thead className="sticky top-0 bg-muted">
                            <tr>
                              {result.columns.map((c, i) => (
                                <th key={i} className={cell}>
                                  {c}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {result.rows.map((row, i) => (
                              <tr key={i}>
                                {row.map((v, j) => (
                                  <td key={j} className={cell} title={String(v ?? 'NULL')}>
                                    {String(v ?? 'NULL')}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
