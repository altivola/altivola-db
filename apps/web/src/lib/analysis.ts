import type { Cell, Result } from './api'

export function numeric(value: Cell | undefined) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || value.length > 100 || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value))
    return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function summarize(values: Iterable<Cell>) {
  let count = 0,
    numbers = 0,
    sum = 0,
    min = Infinity,
    max = -Infinity,
    nulls = 0
  for (const value of values) {
    count++
    if (value === null) nulls++
    const n = numeric(value)
    if (n === null) continue
    numbers++
    sum += n
    min = Math.min(min, n)
    max = Math.max(max, n)
  }
  return {
    count,
    numbers,
    nulls,
    sum,
    avg: numbers ? sum / numbers : null,
    min: numbers ? min : null,
    max: numbers ? max : null,
  }
}

export function profile(values: Cell[]) {
  const stats = summarize(values)
  const counts = new Map<Cell, number>()
  for (const v of values) if (v !== null) counts.set(v, (counts.get(v) ?? 0) + 1)
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3)
  const bins = Array<number>(10).fill(0)
  if (stats.numbers > 0 && stats.numbers + stats.nulls === values.length) {
    const low = stats.min ?? 0,
      span = (stats.max ?? 0) - low
    for (const v of values) {
      const n = numeric(v)
      if (n === null) continue
      const i = span ? Math.min(9, Math.floor(10 * ((n - low) / span))) : 0
      bins[i] = (bins[i] ?? 0) + 1
    }
  }
  return { ...stats, distinct: counts.size, top, bins }
}

export type Snapshot = {
  columns: string[]
  rows: Cell[][]
  total: number
  partial: boolean
  error?: string
  message?: string
  keys: number[]
}
export type Run = {
  number: number
  at: number
  sql: string
  clipped: boolean
  database: string
  mode: string
  ms: number
  results: Snapshot[]
  total: number
  rows?: number
  affected?: number
  limited?: boolean
  error?: string
}

export function captureRun(
  previous: Run[],
  sql: string,
  database: string,
  mode: string,
  ms: number,
  results: Result[],
  lastSavedNumber = 0,
): Run[] {
  // Capture a bounded preview for the timeline and any explicitly saved runs.
  let remaining = 256_000
  const snapshots = results.slice(0, 16).map((r) => {
    const columns = r.columns.slice(0, 128).map((c) => c.name.slice(0, 128))
    const rows: Cell[][] = []
    for (const row of r.rows) {
      if (rows.length >= 500 || remaining <= 0) break
      const cells = row.slice(0, columns.length)
      remaining -= cells.reduce<number>((size, v) => size + (typeof v === 'string' ? v.length : 0) + 16, 16)
      if (remaining < 0) break
      rows.push(cells)
    }
    const keys = r.edit?.key.map((k) => r.edit?.columns.indexOf(k) ?? -1) ?? []
    return {
      columns,
      rows,
      total: r.rows.length,
      keys,
      partial:
        r.truncated ||
        rows.length < r.rows.length ||
        columns.length < r.columns.length ||
        r.columns.some((c) => c.name.length > 128),
      error: r.error?.slice(0, 1024),
      message: (r.message || (!columns.length ? `${r.affected} affected` : '')).slice(0, 512),
    }
  })
  return [
    {
      number: Math.max(previous[0]?.number ?? 0, lastSavedNumber) + 1,
      at: Date.now(),
      sql: sql.slice(0, 65536),
      clipped: sql.length > 65536,
      database,
      mode,
      ms,
      results: snapshots,
      total: results.length,
      rows: results.reduce((sum, result) => sum + result.rows.length, 0),
      affected: results.reduce((sum, result) => sum + result.affected, 0),
      limited: results.some((result) => result.truncated),
      error: results.find((result) => result.error)?.error?.slice(0, 1024),
    },
    ...previous.slice(0, 9),
  ]
}

export function uniqueKey(s: Snapshot, keys: number[]) {
  if (!keys.length || keys.some((i) => i < 0 || i >= s.columns.length)) return false
  const seen = new Set<string>()
  return s.rows.every((row) => {
    const values = keys.map((i) => row[i])
    if (values.some((v) => v == null)) return false
    const key = JSON.stringify(values)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
export function keyOptions(a: Snapshot, b: Snapshot) {
  const candidates = a.columns.map((_, i) => [i])
  if (a.keys.length > 1 && JSON.stringify(a.keys) === JSON.stringify(b.keys)) candidates.unshift(a.keys)
  return candidates.filter((k) => uniqueKey(a, k) && uniqueKey(b, k))
}
export type Change = { before?: Cell[]; after?: Cell[] }
export function compareRows(a: Snapshot, b: Snapshot, keys: number[]): Change[] {
  // Full-row matching counts duplicates independently and ignores row order.
  const key = (row: Cell[]) => JSON.stringify(keys.length ? keys.map((i) => row[i]) : row)
  const unmatched = new Map<string, Cell[][]>()
  for (const row of a.rows) {
    const id = key(row)
    const bucket = unmatched.get(id) ?? []
    bucket.push(row)
    unmatched.set(id, bucket)
  }
  const changes: Change[] = []
  for (const after of b.rows) {
    const before = unmatched.get(key(after))?.pop()
    if (!before) changes.push({ after })
    else if (before.some((v, i) => v !== after[i])) changes.push({ before, after })
  }
  for (const bucket of unmatched.values()) for (const before of bucket) changes.push({ before })
  return changes
}
