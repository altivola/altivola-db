import { useVirtualizer } from '@tanstack/react-virtual'
import { cn } from 'cn'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Braces,
  ChartNoAxesColumn,
  ChartPie,
  Clock3,
  Copy,
  KeyRound,
  Link2,
  Pin,
  ScanSearch,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { summarize } from '@/lib/analysis'
import { api, type Conn, message, type Result } from '@/lib/api'
import {
  asCSV,
  asJSON,
  barScale,
  buildOps,
  canEdit,
  cellChange,
  cellText,
  copyText,
  displayNumber,
  editableCol,
  emptyPending,
  isIns,
  numericTypes,
  originalFor,
  prettyJSON,
  type RowRef,
  withChange,
} from '@/lib/grid'
import { activeConn, type Pending, pendingCount, runQuery, setView, updateTab, useApp } from '@/lib/state'
import { Analysis, fmt } from './analysis'
import { CellDialog, type CellDialogState } from './cell-dialog'

const copy = async (text: string) => toast((await copyText(text)) ? 'Copied' : 'Copy failed')

export function Results() {
  const tab = useApp((s) => s.tabs.find((t) => t.id === s.active))
  const conn = useApp((s) => activeConn(s))
  const view = useApp((s) => s.view)
  const [saveError, setSaveError] = useState('')
  const [mode, setMode] = useState<'Chart' | 'Insights' | null>(null)
  const [saving, setSaving] = useState(false)

  const r = tab?.results[tab.rtab]
  const pending = tab?.pending[tab.rtab]
  const n = pendingCount(pending)
  const hasGrid = !!r && !r.error && r.columns.length > 0
  const editable = hasGrid && canEdit(r, conn) && view !== 'json'

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new result clears the old save error
  useEffect(() => setSaveError(''), [r])

  if (!tab || !conn) {
    return (
      <div className="h-full rounded-[19px] bg-card shadow-xs">
        <Empty>Run a query to see results.</Empty>
      </div>
    )
  }

  const setPending = (p: Pending | undefined) =>
    updateTab(tab.id, (t) => {
      const next = { ...t.pending }
      if (p) next[t.rtab] = p
      else delete next[t.rtab]
      return { pending: next }
    })

  async function submit() {
    if (!tab || !conn || !r?.edit || !pending) return
    const ops = buildOps(r, conn, pending)
    if (!ops.length) return setPending(undefined)
    const dels = Object.keys(pending.del).length
    if (dels && !confirm(`Delete ${dels} row${dels === 1 ? '' : 's'} from ${r.edit.object}?`)) return
    setSaving(true)
    try {
      const res = await api.connections.edit({
        id: conn.id,
        database: r.edit.database || tab.db || '',
        object: r.edit.object,
        ops,
      })
      toast(res.message || 'Saved')
      setPending(undefined)
      // Re-read only the statement behind this result: the rest of the script may write.
      const again = r.statement ?? tab.lastQuery
      if (again) await runQuery({ ...tab, pending: {} }, again, { keepPending: true })
    } catch (e) {
      setSaveError(message(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col rounded-[19px] bg-card px-3 pb-2 shadow-xs">
      <div className="flex max-h-[45%] shrink-0 flex-wrap items-center gap-x-2 gap-y-1 overflow-auto px-1 py-3 text-xs">
        {tab.runs?.[0] && (
          <span className="text-[11px] text-muted-foreground" title="Last executed query">
            Run #{tab.runs[0].number}
          </span>
        )}
        {tab.results.length > 1 ? (
          <div className="flex min-w-0 gap-1 overflow-x-auto" role="tablist">
            {tab.results.map((x, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === tab.rtab}
                title={x.statement}
                onClick={() => updateTab(tab.id, { rtab: i })}
                className={cn(
                  'h-6 shrink-0 rounded-md border px-2',
                  i === tab.rtab
                    ? 'border-input bg-muted font-medium'
                    : 'border-transparent text-muted-foreground hover:bg-accent',
                  x.error && 'text-destructive',
                )}
              >
                {x.title || `#${i + 1}`}
              </button>
            ))}
          </div>
        ) : (
          <span className="font-display text-lg font-semibold">{r?.title || 'Results'}</span>
        )}
        <span className="min-w-0 truncate py-1 text-[11px] text-muted-foreground">
          {tab.running ? 'Running…' : r ? <Meta r={r} editable={editable} /> : null}
        </span>
        <span className="flex-1" />
        {editable && (
          <>
            <Button size="xs" variant="ghost" onClick={() => grid.addRow?.()}>
              + Row
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => grid.deleteRow?.()}
              title="Delete the selected row (Delete key)"
            >
              − Row
            </Button>
            <Button size="xs" variant="ghost" onClick={() => grid.setNull?.()} title="Set the selected cell to NULL">
              NULL
            </Button>
            {n > 0 && (
              <>
                <Button size="xs" variant="outline" onClick={() => setPending(undefined)}>
                  Discard
                </Button>
                <Button
                  size="xs"
                  variant="highlight"
                  disabled={saving}
                  onClick={submit}
                  title="Save the changes in one go"
                >
                  Submit {n} edit{n === 1 ? '' : 's'}
                </Button>
              </>
            )}
          </>
        )}
        {hasGrid && !!r.docs?.length && (
          <div className="flex rounded-md border border-input bg-muted p-0.5">
            {(['grid', 'json'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={cn(
                  'rounded px-2 py-0.5',
                  view === v ? 'bg-background font-medium shadow-xs' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {v === 'json' ? 'JSON' : 'Grid'}
              </button>
            ))}
          </div>
        )}
        {hasGrid && (
          <>
            <Button size="xs" variant="ghost" onClick={() => setMode('Chart')}>
              <ChartPie /> Chart
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setMode('Insights')}>
              <ScanSearch /> Insights
            </Button>
            {mode && <Analysis r={r} mode={mode} close={() => setMode(null)} />}
            <Button size="xs" variant="ghost" onClick={() => copy(asCSV(r))}>
              <Copy /> Copy CSV
            </Button>
            <Button size="xs" variant="ghost" onClick={() => copy(asJSON(r))}>
              <Braces /> Copy JSON
            </Button>
          </>
        )}
      </div>
      {saveError && <p className="px-1 text-xs text-destructive">Not saved: {saveError}</p>}
      <div className="min-h-0 flex-1 overflow-auto">
        {!r ? (
          <Empty>Run a query to see results.</Empty>
        ) : r.error ? (
          <pre className="m-3 whitespace-pre-wrap rounded-lg border border-destructive/40 bg-destructive/10 p-3 font-mono text-sm text-destructive">
            {r.error}
          </pre>
        ) : !hasGrid ? (
          <div className="m-3 font-mono text-sm">{r.message || 'OK'}</div>
        ) : view === 'json' && r.docs?.length ? (
          <pre className="h-full overflow-auto p-3 font-mono text-xs">{r.docs.map(prettyJSON).join('\n\n')}</pre>
        ) : (
          <Grid
            key={`${tab.id}:${tab.rtab}:${tab.runs?.[0]?.number ?? 0}`}
            r={r}
            conn={conn}
            editable={editable}
            pending={pending}
            setPending={setPending}
          />
        )}
      </div>
    </div>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-2 py-3 text-[13px] text-muted-foreground">
      <img className="h-20" src="/mata-belo.webp" alt="" />
      <strong className="font-display text-xl font-semibold text-foreground">Ready when you are</strong>
      {children}
    </div>
  )
}

function Meta({ r, editable }: { r: Result; editable: boolean }) {
  const parts: string[] = []
  if (r.columns.length) parts.push(`${r.rows.length} row${r.rows.length === 1 ? '' : 's'}`)
  else if (r.affected) parts.push(`${r.affected} affected`)
  if (r.message && !r.columns.length) parts.push(r.message)
  if (r.message && r.title && r.columns.length) parts.push(r.message)
  parts.push(`${r.ms} ms`)
  return (
    <span>
      <span className="mr-2 rounded-full bg-muted px-2 py-1 font-medium text-foreground">{parts[0]}</span>
      {parts.slice(1).join(' · ')}
      {r.truncated && (
        <span className="text-amber-600 dark:text-amber-400">
          {' '}
          · more rows exist, raise the limit or refine the query
        </span>
      )}
      {editable && r.edit && (
        <span>
          {' · '}
          <span title="Double-click a cell to edit">{r.edit.object} · editable</span>
        </span>
      )}
    </span>
  )
}

/** The grid's actions, so the bar above it can call them. */
const grid: { addRow?: () => void; deleteRow?: () => void; setNull?: () => void } = {}

type Selected = { ref: RowRef; ci: number }

function colWidth(r: Result, ci: number, format: boolean): number {
  const col = r.columns[ci]
  let max = (col?.name.length ?? 4) + (col?.type ? col.type.length + 2 : 0)
  for (let i = 0; i < Math.min(r.rows.length, 200); i++) {
    const raw = cellText(r.rows[i]?.[ci])
    max = Math.max(max, Math.min((format ? displayNumber(raw) : raw).length, 60))
  }
  return Math.min(Math.max(max, 5), 60) * 8 + 48
}

function SmartValue({ text, type }: { text: string; type?: string }) {
  if (text.length > 300 && (text.length > 8192 || !/^[{[]/.test(text))) return <>{text.slice(0, 300)}…</>
  if (/^(true|false)$/i.test(text) || (/^(bool|boolean)$/i.test(type ?? '') && /^[tf]$/.test(text)))
    return (
      <span
        className={cn(
          'rounded-full px-2 py-0.5 text-xs',
          /^t/i.test(text)
            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            : 'bg-muted text-muted-foreground',
        )}
      >
        {text}
      </span>
    )
  if (/^#(?:[a-f0-9]{3}|[a-f0-9]{4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(text))
    return (
      <>
        <span className="mr-2 inline-block size-3 rounded-sm border align-middle" style={{ backgroundColor: text }} />
        {text}
      </>
    )
  if (/^https?:\/\/[^\s]+$/i.test(text))
    return (
      <span className="text-sky-700 dark:text-highlight" title={text}>
        <Link2 className="mr-1 inline size-3" />
        {text}
      </span>
    )
  if (/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(text) && Number.isFinite(Date.parse(text)))
    return (
      <span title={new Date(text).toLocaleString()}>
        <Clock3 className="mr-1 inline size-3 text-muted-foreground" />
        {text}
      </span>
    )
  if (/^[{[]/.test(text)) {
    try {
      const value = JSON.parse(text)
      return (
        <span title={prettyJSON(text)}>
          <Braces className="mr-1 inline size-3 text-muted-foreground" />
          {Array.isArray(value) ? `${value.length} items` : `${Object.keys(value).length} keys`} · {text.slice(0, 300)}
        </span>
      )
    } catch {
      /* Plain text */
    }
  }
  return <>{text.length > 300 ? `${text.slice(0, 300)}…` : text}</>
}

const rowHeight = 36

function Grid({
  r,
  conn,
  editable,
  pending,
  setPending,
}: {
  r: Result
  conn: Conn
  editable: boolean
  pending: Pending | undefined
  setPending: (p: Pending | undefined) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null)
  const [pins, setPins] = useState<number[]>([])
  const [rangeEnd, setRangeEnd] = useState<Selected | null>(null)
  const dragging = useRef(false)
  useEffect(() => {
    const stop = () => {
      dragging.current = false
    }
    window.addEventListener('mouseup', stop)
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('mouseup', stop)
      window.removeEventListener('blur', stop)
    }
  }, [])
  const [sel, setSel] = useState<Selected | null>(null)
  const [editing, setEditing] = useState<Selected | null>(null)
  const [dialog, setDialog] = useState<CellDialogState | null>(null)
  const p = pending ?? emptyPending()

  const scales = useMemo(() => r.columns.map((_, i) => barScale(r, i)), [r])
  const [bar, setBar] = useState<number | null>(null)
  const barIndex = bar ?? scales.findIndex(Boolean)
  const widths = useMemo(
    () => r.columns.map((_, i) => colWidth(r, i, !!scales[i]) + 22 + (scales[i] ? (i === barIndex ? 92 : 20) : 0)),
    [r, scales, barIndex],
  )
  const order = useMemo(() => {
    const idx = r.rows.map((_, i) => i)
    if (!sort) return idx
    const { col, dir } = sort
    const numeric =
      !!scales[col] ||
      numericTypes.has(r.columns[col]?.type ?? '') ||
      r.rows.every((row) => row[col] === null || typeof row[col] === 'number')
    return idx.sort((a, b) => {
      const x = r.rows[a]?.[col]
      const y = r.rows[b]?.[col]
      if (x === null || x === undefined) return y == null ? 0 : 1
      if (y === null || y === undefined) return -1
      const c = numeric ? Number(x) - Number(y) : cellText(x).localeCompare(cellText(y), undefined, { numeric: true })
      return dir * c
    })
  }, [r, sort, scales])

  const refs: RowRef[] = useMemo(
    () => [...order.map((row) => ({ row })), ...p.ins.map((_, ins) => ({ ins }))],
    [order, p.ins],
  )

  const virtual = useVirtualizer({
    count: refs.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: 20,
  })

  const nextEditable = (ci: number, dir: 1 | -1) => {
    for (let i = ci + dir; i >= 0 && i < r.columns.length; i += dir) if (editableCol(r, conn, i)) return i
    return null
  }

  const save = (ref: RowRef, ci: number, text: string, isNull: boolean) => {
    try {
      setPending(withChange(p, r, conn, ref, ci, text, isNull))
    } catch (e) {
      toast(message(e))
    }
  }

  const startEdit = (ref: RowRef, ci: number) => {
    const change = cellChange(p, ref, ci)
    const start = change ? (change.wire === null ? '' : change.text) : originalFor(r, conn, ref, ci).text
    if (start.length > 200 || start.includes('\n')) {
      setDialog({
        title: r.columns[ci]?.name ?? '',
        text: start,
        apply: (text) => save(ref, ci, text, false),
      })
      return
    }
    setEditing({ ref, ci })
  }

  grid.addRow = () => {
    const ins = p.ins.length
    setPending({ ...p, ins: [...p.ins, {}] })
    // Start after the key: keys are usually generated (serial, identity, _id).
    let ci = r.columns.findIndex((_, i) => editableCol(r, conn, i) && !r.edit?.key.includes(r.edit.columns[i] ?? ''))
    if (ci < 0) ci = nextEditable(-1, 1) ?? -1
    setTimeout(() => {
      virtual.scrollToIndex(refs.length, { align: 'end' })
      if (ci >= 0) setEditing({ ref: { ins }, ci })
    })
  }
  grid.deleteRow = () => {
    if (!sel || multi) return toast('Select one cell in the row first')
    const ref = sel.ref
    if (isIns(ref)) setPending({ ...p, ins: p.ins.filter((_, i) => i !== ref.ins) })
    else {
      const del = { ...p.del }
      if (del[ref.row]) delete del[ref.row]
      else del[ref.row] = true
      setPending({ ...p, del })
    }
    setSel(null)
  }
  grid.setNull = () => {
    if (!sel || multi || !editableCol(r, conn, sel.ci)) return toast('Select an editable cell first')
    save(sel.ref, sel.ci, '', true)
  }

  const valueAt = (ref: RowRef, ci: number) => {
    const change = cellChange(p, ref, ci)
    if (change) return change.value
    return isIns(ref) ? null : (r.rows[ref.row]?.[ci] ?? null)
  }

  const columns = [...pins, ...r.columns.map((_, i) => i).filter((i) => !pins.includes(i))]
  const pinnedStyle = (ci: number) => {
    const at = pins.indexOf(ci)
    if (at < 0) return undefined
    return { left: 48 + pins.slice(0, at).reduce((sum, i) => sum + (widths[i] ?? 0), 0) }
  }
  const togglePin = (ci: number) => {
    setRangeEnd(null)
    if (pins.includes(ci)) setPins(pins.filter((i) => i !== ci))
    else if (
      48 + [...pins, ci].reduce((sum, i) => sum + (widths[i] ?? 0), 0) >
      (scroller.current?.clientWidth ?? 0) - 90
    )
      toast('Leave space for the other columns. Unpin a column or widen the grid.')
    else setPins([...pins, ci])
  }
  const indexes = (point: Selected) =>
    [refs.findIndex((r) => sameRef(r, point.ref)), columns.indexOf(point.ci)] as const
  const [r0, c0] = sel ? indexes(sel) : [-1, -1]
  const [r1, c1] = rangeEnd ? indexes(rangeEnd) : [r0, c0]
  const multi = !!sel && !!rangeEnd && Math.min(r0, c0, r1, c1) >= 0 && (r0 !== r1 || c0 !== c1)
  const inRange = (ri: number, ci: number) =>
    multi && ri >= Math.min(r0, r1) && ri <= Math.max(r0, r1) && ci >= Math.min(c0, c1) && ci <= Math.max(c0, c1)
  function* selection() {
    for (let ri = Math.min(r0, r1); ri <= Math.max(r0, r1); ri++) {
      const ref = refs[ri]
      if (ref) for (let i = Math.min(c0, c1); i <= Math.max(c0, c1); i++) yield valueAt(ref, columns[i] ?? 0)
    }
  }
  const summary = multi ? summarize(selection()) : null
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (editing || !sel) return
    if (e.key === 'Escape') {
      setSel(null)
      setRangeEnd(null)
      return
    }
    if (multi) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault()
        const width = Math.abs(c1 - c0) + 1
        void copy(Array.from(selection(), (v, i) => (i === 0 ? '' : i % width ? '\t' : '\n') + cellText(v)).join(''))
      }
      return
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && editable) {
      e.preventDefault()
      grid.deleteRow?.()
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'c' && !window.getSelection()?.toString()) {
      e.preventDefault()
      void copy(cellText(valueAt(sel.ref, sel.ci)))
    }
  }

  const total = widths.reduce((a, b) => a + b, 48)
  const items = virtual.getVirtualItems()
  const padTop = items[0]?.start ?? 0
  const padBottom = virtual.getTotalSize() - (items[items.length - 1]?.end ?? 0)

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the grid takes keys for its selected cell */}
      <div
        ref={scroller}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="min-h-0 flex-1 overflow-auto outline-none focus-visible:outline-none"
      >
        <table
          className={cn(
            'border-separate border-spacing-0 font-mono text-[13px] tabular-nums',
            !pins.length && 'min-w-full',
          )}
          style={{ width: total, tableLayout: 'fixed' }}
        >
          <colgroup>
            <col style={{ width: 48 }} />
            {columns.map((i) => (
              <col key={i} style={{ width: widths[i] }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-10 bg-card font-sans text-xs">
            <tr>
              <th className="sticky left-0 z-10 rounded-l-xl bg-muted px-2 text-center font-normal text-muted-foreground">
                #
              </th>
              {columns.map((i) => {
                const c = r.columns[i]
                if (!c) return null
                const isKey = editable && r.edit?.key.includes(r.edit.columns[i] ?? '')
                return (
                  <th
                    key={i}
                    title={
                      (c.type ? `${c.name} (${c.type})` : c.name) +
                      (editable && !editableCol(r, conn, i) ? ', read-only' : '')
                    }
                    aria-sort={sort?.col === i ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
                    style={pinnedStyle(i)}
                    className={cn(
                      'group/head bg-muted px-2.5 text-left font-medium last:rounded-r-xl',
                      pins.includes(i) && 'sticky z-[2] border-r border-input',
                    )}
                  >
                    <div className="flex h-9 items-center gap-1">
                      <button
                        type="button"
                        className={cn(
                          'group flex min-w-0 flex-1 items-center gap-1 text-left hover:text-foreground',
                          (scales[i] || numericTypes.has(c.type ?? '')) && 'justify-end',
                        )}
                        onClick={() =>
                          setSort((s) => (s?.col !== i ? { col: i, dir: 1 } : s.dir === 1 ? { col: i, dir: -1 } : null))
                        }
                      >
                        {isKey && <KeyRound className="size-3 shrink-0" />}
                        <span className="truncate">{c.name}</span>
                        {c.type && (
                          <span className="truncate font-mono text-[10px] font-normal text-muted-foreground">
                            {c.type}
                          </span>
                        )}
                        {sort?.col === i ? (
                          sort.dir === 1 ? (
                            <ArrowUp className="size-3 shrink-0" />
                          ) : (
                            <ArrowDown className="size-3 shrink-0" />
                          )
                        ) : (
                          <ArrowUpDown className="size-3 shrink-0 opacity-0 group-hover:opacity-70 group-focus-visible:opacity-70" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label={`Pin ${c.name}`}
                        aria-pressed={pins.includes(i)}
                        title={pins.includes(i) ? 'Unpin column' : 'Pin column'}
                        onClick={() => togglePin(i)}
                        className="rounded p-1 opacity-0 hover:bg-background focus-visible:opacity-100 aria-pressed:opacity-100 group-hover/head:opacity-100"
                      >
                        <Pin className="size-3" />
                      </button>
                      {scales[i] && (
                        <button
                          type="button"
                          aria-label={`Data bars for ${c.name}`}
                          aria-pressed={barIndex === i}
                          title={barIndex === i ? 'Hide data bars' : `Compare ${c.name} across these rows`}
                          onClick={() => setBar(barIndex === i ? -1 : i)}
                          className="rounded-md p-1 text-muted-foreground hover:text-foreground aria-pressed:bg-highlight aria-pressed:text-highlight-foreground"
                        >
                          <ChartNoAxesColumn className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {padTop > 0 && (
              <tr>
                <td style={{ height: padTop }} />
              </tr>
            )}
            {items.map((item) => {
              const ref = refs[item.index] as RowRef
              const inserted = isIns(ref)
              const deleted = !inserted && !!p.del[ref.row]
              return (
                <tr
                  key={item.key}
                  style={{ height: rowHeight }}
                  className={cn(
                    'group/row hover:bg-muted/70',
                    sel && sameRef(sel.ref, ref) && 'bg-accent/60',
                    deleted && 'line-through opacity-50',
                    inserted && 'bg-highlight/20',
                  )}
                >
                  <td className="sticky left-0 z-[1] border-b border-border/70 bg-card px-2 text-center text-[11px] text-muted-foreground group-hover/row:bg-muted">
                    {inserted ? '+' : ref.row + 1}
                  </td>
                  {columns.map((ci, displayIndex) => {
                    const col = r.columns[ci]
                    if (!col) return null
                    const change = cellChange(p, ref, ci)
                    const v = valueAt(ref, ci)
                    const isNull = v === null || v === undefined
                    const text = isNull ? 'NULL' : change ? change.text : cellText(v)
                    const scale = ci === barIndex && !isNull && !change && !inserted ? scales[ci] : null
                    const formatted = scales[ci] && !change && !inserted && !isNull ? displayNumber(text) : text
                    const segment = scale?.segment(Number(v))
                    const numeric = !!scales[ci] || typeof v === 'number' || numericTypes.has(col.type ?? '')
                    const selected = sel && sel.ci === ci && sameRef(sel.ref, ref)
                    const isEditing = editing && editing.ci === ci && sameRef(editing.ref, ref)
                    return (
                      // biome-ignore lint/a11y/useKeyWithClickEvents: the grid itself takes keys for the selected cell
                      <td
                        key={ci}
                        title={formatted !== text || text.length > 60 ? text.slice(0, 500) : undefined}
                        style={pinnedStyle(ci)}
                        onMouseDown={(e) => {
                          if (e.button !== 0 || editing) return
                          e.preventDefault()
                          scroller.current?.focus({ preventScroll: true })
                          dragging.current = true
                          if (e.shiftKey && sel) setRangeEnd({ ref, ci })
                          else {
                            setSel({ ref, ci })
                            setRangeEnd(null)
                          }
                        }}
                        onMouseEnter={(e) => {
                          if (dragging.current && e.buttons === 1) setRangeEnd({ ref, ci })
                        }}
                        onClick={(e) => {
                          if (e.detail === 0) setSel({ ref, ci })
                        }}
                        onDoubleClick={() => {
                          if (editable && editableCol(r, conn, ci) && !deleted) startEdit(ref, ci)
                          else setDialog({ title: col.name, text: isNull ? 'NULL' : prettyJSON(cellText(v)) })
                        }}
                        className={cn(
                          'truncate border-b border-border/70 px-2.5',
                          pins.includes(ci) && 'sticky z-[1] border-r border-input bg-card',
                          !isEditing && 'select-none',
                          inRange(item.index, displayIndex) && 'bg-accent text-accent-foreground',
                          isNull && 'italic text-muted-foreground',
                          numeric && !isNull && 'text-right',
                          change && 'bg-highlight text-highlight-foreground',
                          selected && 'rounded-md outline-2 -outline-offset-2 outline-ring',
                          isEditing && 'p-0',
                        )}
                      >
                        {isEditing ? (
                          <CellInput
                            initial={
                              change ? (change.wire === null ? '' : change.text) : originalFor(r, conn, ref, ci).text
                            }
                            onDone={(value, save_, move) => {
                              setEditing(null)
                              if (save_) {
                                const wasNull = change ? change.wire === null : originalFor(r, conn, ref, ci).isNull
                                // An empty input on a NULL cell stays NULL; use the NULL button to null a value.
                                save(ref, ci, value, value === '' && wasNull)
                              }
                              if (move) {
                                const next = nextEditable(ci, move)
                                if (next !== null) setTimeout(() => startEdit(ref, next))
                              }
                              scroller.current?.focus()
                            }}
                          />
                        ) : isNull ? (
                          <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] not-italic">NULL</span>
                        ) : segment ? (
                          <div className="flex items-center justify-end gap-3">
                            <span className="truncate">{formatted}</span>
                            <span aria-hidden="true" className="relative h-1.5 w-[72px] shrink-0 rounded-full bg-muted">
                              <span
                                className={cn(
                                  'absolute inset-y-0 rounded-full',
                                  Number(v) < 0 ? 'bg-orange-500 dark:bg-orange-300' : 'bg-[#429ac1] dark:bg-[#81bbd6]',
                                )}
                                style={{
                                  left: `${segment.left}%`,
                                  width: `${segment.width}%`,
                                }}
                              />
                            </span>
                          </div>
                        ) : (
                          <SmartValue text={formatted} type={col.type} />
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
            {padBottom > 0 && (
              <tr>
                <td style={{ height: padBottom }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {summary && (
        <div className="flex shrink-0 items-center gap-4 overflow-auto whitespace-nowrap rounded-xl bg-muted px-3 py-2 text-xs tabular-nums">
          <strong>{summary.count} cells</strong>
          {summary.numbers > 0 && (
            <>
              <span>Sum {fmt(summary.sum)}</span>
              <span>Avg {fmt(summary.avg)}</span>
              <span>Min {fmt(summary.min)}</span>
              <span>Max {fmt(summary.max)}</span>
            </>
          )}
          {summary.nulls > 0 && <span>{summary.nulls} null</span>}
        </div>
      )}
      {dialog && <CellDialog state={dialog} onClose={() => setDialog(null)} />}
    </div>
  )
}

const sameRef = (a: RowRef, b: RowRef) =>
  isIns(a) && isIns(b) ? a.ins === b.ins : !isIns(a) && !isIns(b) && a.row === b.row

function CellInput({
  initial,
  onDone,
}: {
  initial: string
  onDone: (value: string, save: boolean, move?: 1 | -1) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  const finish = (save: boolean, move?: 1 | -1) => {
    if (done.current) return
    done.current = true
    onDone(ref.current?.value ?? '', save, move)
  }
  return (
    <input
      ref={ref}
      defaultValue={initial}
      placeholder="NULL"
      className="h-full w-full bg-background px-2 font-mono text-xs outline-2 -outline-offset-2 outline-highlight"
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') {
          e.preventDefault()
          finish(true)
        } else if (e.key === 'Escape') {
          e.preventDefault()
          finish(false)
        } else if (e.key === 'Tab') {
          e.preventDefault()
          finish(true, e.shiftKey ? -1 : 1)
        }
      }}
      onBlur={() => finish(true)}
    />
  )
}
