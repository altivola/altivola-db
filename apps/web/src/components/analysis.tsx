import { useState } from 'react'
import { numeric, profile } from '@/lib/analysis'
import type { Result } from '@/lib/api'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog'

export const fmt = (n: number | null) => (n === null ? '—' : n.toLocaleString(undefined, { maximumFractionDigits: 4 }))
const colors = ['#489bc5', '#32af92', '#ae83dd', '#dc995d', '#d06e91', '#7593e8']
const select = 'max-w-40 rounded-lg bg-muted p-2'
function Chart({ r }: { r: Result }) {
  const options = r.columns
    .map((c, i) => ({ name: c.name, i }))
    .filter(
      ({ i }) =>
        r.rows.some((row) => numeric(row[i]) !== null) &&
        r.rows.every((row) => row[i] == null || numeric(row[i]) !== null),
    )
  const [kind, setKind] = useState('Bar')
  const [x, setX] = useState(0)
  const [y, setY] = useState(options.find((c) => c.i !== 0)?.i ?? options[0]?.i ?? 0)
  if (!options.length) return <p>No numeric column to chart.</p>
  const points = r.rows.slice(0, 40).flatMap((row) => {
    const n = numeric(row[y])
    return n === null ? [] : [{ n, label: String(row[x] ?? 'NULL') }]
  })
  const values = points.map((p) => p.n)
  const min = Math.min(0, ...values),
    max = Math.max(0, ...values)
  const pos = (n: number) => 210 - ((n - min) / (max - min || 1)) * 190
  const dx = 600 / points.length
  const total = values.reduce((sum, n) => sum + n, 0)
  let offset = 0
  const slices = values.map((v, i) => {
    const start = offset
    offset += (v / total) * 100
    return `${colors[i % colors.length]} ${start}% ${offset}%`
  })
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <select aria-label="Chart type" className={select} value={kind} onChange={(e) => setKind(e.target.value)}>
          {['Bar', 'Line', 'Pie'].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <label>
          Label{' '}
          <select className={select} value={x} onChange={(e) => setX(+e.target.value)}>
            {r.columns.map((c, i) => (
              <option key={i} value={i}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Value{' '}
          <select className={select} value={y} onChange={(e) => setY(+e.target.value)}>
            {options.map((c) => (
              <option key={c.i} value={c.i}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="rounded-xl bg-card p-4">
        {!points.length ? (
          <p>No values in this preview.</p>
        ) : kind === 'Pie' ? (
          min < 0 || !total ? (
            <p>Pie charts need nonnegative values with a positive total.</p>
          ) : (
            <div
              className="mx-auto size-48 rounded-full"
              style={{ background: `conic-gradient(${slices.join(',')})` }}
            />
          )
        ) : (
          <svg
            viewBox="0 0 680 250"
            className="w-full"
            role="img"
            aria-label={`${kind} chart of ${r.columns[y]?.name}`}
          >
            {[...new Set([max, 0, min])].map((n) => (
              <g key={n}>
                <text x={63} y={pos(n) + 4} fill="currentColor" fontSize="11" textAnchor="end">
                  {n.toLocaleString(undefined, { notation: 'compact' })}
                </text>
                <line x1="70" x2="670" y1={pos(n)} y2={pos(n)} stroke="currentColor" opacity=".18" />
              </g>
            ))}
            {kind === 'Line' && (
              <polyline
                fill="none"
                stroke={colors[0]}
                strokeWidth="2"
                points={points.map((p, i) => `${70 + dx * (i + 0.5)},${pos(p.n)}`).join(' ')}
              />
            )}
            {points.map((p, i) => {
              const cx = 70 + dx * (i + 0.5),
                py = pos(p.n),
                w = Math.min(60, dx * 0.65)
              return (
                <g key={i} fill={colors[0]}>
                  <title>
                    {p.label} · {fmt(p.n)}
                  </title>
                  {kind === 'Bar' ? (
                    <rect x={cx - w / 2} y={Math.min(py, pos(0))} width={w} height={Math.abs(py - pos(0))} rx="3" />
                  ) : (
                    <circle cx={cx} cy={py} r="4" />
                  )}
                  {i % Math.ceil(points.length / 8) === 0 && (
                    <text x={cx} y={232} fontSize="11" textAnchor="middle" fill="currentColor">
                      {p.label.slice(0, 10)}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
        )}
      </div>
      <div className="grid max-h-40 grid-cols-2 gap-x-6 gap-y-1 overflow-auto text-xs">
        {points.map((p, i) => (
          <div className="flex items-center gap-2" key={i}>
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ background: colors[kind === 'Pie' ? i % colors.length : 0] }}
            />
            <span className="truncate">{p.label}</span>
            <span className="ml-auto font-mono">{fmt(p.n)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Insights({ r }: { r: Result }) {
  return (
    <div className="overflow-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr>
            {['Column', 'Nulls', 'Distinct', 'Distribution', 'Average'].map((h) => (
              <th key={h} className="p-2">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.columns.map((c, i) => {
            const s = profile(r.rows.map((row) => row[i] ?? null))
            const peak = Math.max(...s.bins)
            return (
              <tr key={i} className="border-t">
                <td className="p-2 font-medium">{c.name}</td>
                <td className="p-2">
                  {s.nulls} ({((100 * s.nulls) / (s.count || 1)).toFixed(1)}%)
                </td>
                <td className="p-2">{s.distinct}</td>
                <td className="p-2">
                  {peak ? (
                    <>
                      <div className="flex h-9 items-end gap-1">
                        {s.bins.map((n, j) => (
                          <span
                            key={j}
                            className="flex-1 rounded-t bg-sky-500 dark:bg-highlight"
                            title={`${n} rows`}
                            style={{ height: `${(n / peak) * 100}%` }}
                          />
                        ))}
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>{fmt(s.min)}</span>
                        <span>{fmt(s.max)}</span>
                      </div>
                    </>
                  ) : (
                    s.top.map(([v, n]) => (
                      <div className="max-w-60 truncate" key={JSON.stringify(v)}>
                        {n} × {String(v)}
                      </div>
                    ))
                  )}
                </td>
                <td className="p-2">{peak ? fmt(s.avg) : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function Analysis({ r, mode, close }: { r: Result; mode: 'Chart' | 'Insights'; close: () => void }) {
  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-h-[calc(var(--workspace-height)*0.88)] overflow-auto rounded-2xl sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{mode}</DialogTitle>
          <DialogDescription>
            {mode === 'Chart'
              ? 'First 40 returned rows in query order. Null values are skipped.'
              : 'Returned rows only. Distinct counts exclude nulls.'}{' '}
            {r.truncated && 'Result limited.'} Pending edits are excluded.
          </DialogDescription>
        </DialogHeader>
        {mode === 'Chart' ? <Chart r={r} /> : <Insights r={r} />}
      </DialogContent>
    </Dialog>
  )
}
