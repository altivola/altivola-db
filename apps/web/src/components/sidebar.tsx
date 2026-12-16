import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { ChevronDown, ChevronRight, Database, FileCode2, Lock, Pencil, Plus, RefreshCw, Table2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { api, type Conn, type TreeNode } from '@/lib/api'
import {
  activateTab,
  activeConn,
  closeTab,
  hasDbSelect,
  loadTree,
  newTab,
  pendingCount,
  queryTitle,
  runQuery,
  selectConnection,
  setActiveObject,
  showExplorer,
  toggleExpanded,
  toggleFolder,
  useApp,
} from '@/lib/state'
import { wholeText } from './editor'
import { Input } from './ui/input'

const letters: Record<string, string> = {
  postgres: 'PG',
  mongo: 'MG',
  mysql: 'MY',
  sqlite: 'LI',
  d1: 'D1',
  s3: 'S3',
  objects: 'O',
  sqlserver: 'MS',
  redis: 'RD',
  string: 'K',
  hash: 'H',
  list: 'L',
  set: 'S',
  zset: 'Z',
  stream: 'X',
  table: 'T',
  view: 'V',
  matview: 'M',
  foreign: 'F',
  collection: 'C',
  schema: 'S',
  database: 'D',
}

/** Database kinds get their own color, so a long list is easy to scan. */
const kindColors: Record<string, string> = {
  postgres: 'bg-[#e8eefc] text-[#1e40af] dark:bg-[#1b2540] dark:text-[#93b4ff]',
  mongo: 'bg-[#e7f6ee] text-[#166534] dark:bg-[#12291d] dark:text-[#6ee7a0]',
  redis: 'bg-[#fde8e8] text-[#9b1c1c] dark:bg-[#2e1515] dark:text-[#fca5a5]',
  mysql: 'bg-[#fdf0e1] text-[#9a4a00] dark:bg-[#2e2010] dark:text-[#fbbf77]',
  sqlite: 'bg-[#e0f4f4] text-[#0f6b6b] dark:bg-[#0f2626] dark:text-[#6ee0e0]',
  d1: 'bg-[#fdebd8] text-[#8a4208] dark:bg-[#2a1a0c] dark:text-[#f6a35c]',
  sqlserver: 'bg-[#f0e8fc] text-[#5b21b6] dark:bg-[#231a33] dark:text-[#c4b5fd]',
}

export function KindIcon({ kind, active }: { kind: string; active?: boolean }) {
  if (kindColors[kind])
    return (
      <span title={kind} className={cn('grid size-6 shrink-0 place-items-center rounded-lg', kindColors[kind])}>
        <Database className="size-3.5" />
      </span>
    )
  if (kind === 'table' || kind === 'collection') return <Table2 className="size-3.5 shrink-0" />
  return (
    <span
      aria-hidden
      className={cn(
        'inline-grid h-4 min-w-5 shrink-0 place-items-center rounded-[4px] px-1 font-mono text-[9px] font-bold leading-none',
        active ? 'bg-black/10 text-black' : (kindColors[kind] ?? 'bg-muted text-muted-foreground'),
      )}
    >
      {letters[kind] ?? '?'}
    </span>
  )
}

const redisRead: Record<string, (k: string) => string> = {
  string: (k) => `GET ${k}`,
  hash: (k) => `HGETALL ${k}`,
  list: (k) => `LRANGE ${k} 0 99`,
  set: (k) => `SMEMBERS ${k}`,
  zset: (k) => `ZRANGE ${k} 0 99 WITHSCORES`,
  stream: (k) => `XRANGE ${k} - + COUNT 100`,
}

/** Reuse the most recent matching preview, including queries restored from disk. */
function queryObject(conn: Conn, group: TreeNode, obj: TreeNode) {
  let q: string
  switch (conn.kind) {
    case 'mongo':
      q = `${/^[A-Za-z_$][\w$]*$/.test(obj.name) ? `db.${obj.name}` : `db.getCollection(${JSON.stringify(obj.name)})`}.find({})`
      break
    case 'redis': {
      const key = /^[^\s"'\\]+$/.test(obj.name) ? obj.name : JSON.stringify(obj.name)
      q = (redisRead[obj.kind] ?? ((k: string) => `TYPE ${k}`))(key)
      break
    }
    case 's3':
      q = 'LIST'
      break
    case 'sqlserver':
      q = `select top 100 * from ${obj.object};`
      break
    default:
      q = `select * from ${obj.object} limit 100;`
  }
  const db = hasDbSelect(conn) ? (obj.database ?? group.name) : ''
  const { tabs, active } = useApp.getState()
  // The current editor saves on a debounce, so its stored text may be stale.
  const matches = tabs.filter(
    (t) => t.connId === conn.id && t.db === db && (t.id === active ? wholeText() : t.text) === q,
  )
  const existing = matches.find((t) => t.id === active) ?? matches.sort((a, b) => (b.used ?? 0) - (a.used ?? 0))[0]
  if (existing) {
    activateTab(existing.id)
    if (existing.running || existing.results.length || Object.values(existing.pending).some(pendingCount)) return
  }
  void runQuery(existing ?? newTab(conn, q, db), q)
}

const objectKey = (conn: Conn, group: string, name: string) => `o:${conn.id}:${group}:${name}`

/** Selects an object in the tree (opening its connection and group) and shows its columns. */
export function revealObject(conn: Conn, group: TreeNode, child: TreeNode) {
  if (activeConn()?.id !== conn.id) selectConnection(conn, { expand: false })
  toggleExpanded(`c:${conn.id}`, true)
  toggleExpanded(`g:${conn.id}:${group.name}`, true)
  const folder = conn.name.indexOf('/') > 0 ? conn.name.slice(0, conn.name.indexOf('/')) : ''
  if (folder && useApp.getState().collapsed.includes(`f:${folder}`)) toggleFolder(`f:${folder}`)
  showExplorer(true)
  setActiveObject(objectKey(conn, group.name, child.name))
}

const row =
  'flex h-8 w-full cursor-pointer select-none items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-accent'

export function Sidebar({ onAdd, onEdit }: { onAdd: () => void; onEdit: (c: Conn) => void }) {
  const conns = useApp((s) => s.conns)
  const collapsed = useApp((s) => s.collapsed)
  const loaded = useApp((s) => s.loaded)
  const loadError = useApp((s) => s.loadError)
  const active = useApp((s) => s.active)
  const conn = useApp(activeConn)
  useEffect(() => {
    if (!active || !conn) return
    toggleExpanded(`c:${conn.id}`, true)
    const folder = `f:${conn.name.split('/')[0]}`
    if (conn.name.includes('/') && useApp.getState().collapsed.includes(folder)) toggleFolder(folder)
    const frame = requestAnimationFrame(() =>
      document.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' }),
    )
    return () => cancelAnimationFrame(frame)
  }, [active, conn])

  // A name like "li3/dev/db_bvt_v2" puts the connection in folder "li3".
  const folders = new Map<string, Conn[]>()
  for (const c of conns) {
    const slash = c.name.indexOf('/')
    const folder = slash > 0 ? c.name.slice(0, slash) : ''
    folders.set(folder, [...(folders.get(folder) ?? []), c])
  }

  return (
    <aside className="flex h-full flex-col bg-background">
      <div className="flex items-center justify-between pt-2 pb-4 pl-2">
        <span className="font-display text-lg font-semibold">Queries</span>
        <Button size="xs" variant="ghost" title="New connection" aria-label="New connection" onClick={onAdd}>
          <Plus /> Connect
        </Button>
      </div>
      <nav className="min-h-0 flex-1 overflow-auto pb-4" aria-label="Queries by connection">
        {loadError && <p className="px-2 text-xs text-destructive">{loadError}</p>}
        {loaded && !conns.length && !loadError && (
          <p className="px-2 text-xs text-muted-foreground">No connections yet. Click Connect to add one.</p>
        )}
        {[...folders].map(([folder, list]) => {
          if (!folder) return list.map((c) => <ConnNode key={c.id} conn={c} label={c.name} depth={0} onEdit={onEdit} />)
          const key = `f:${folder}`
          const open = !collapsed.includes(key)
          return (
            <div key={key} className="mt-2 first:mt-0">
              <button
                type="button"
                className={cn(row, 'h-6 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase')}
                onClick={() => toggleFolder(key)}
                aria-expanded={open}
              >
                {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
                <span className="truncate">{folder}</span>
                <span className="ml-auto font-normal tracking-normal">{list.length}</span>
              </button>
              {open &&
                list.map((c) => (
                  <ConnNode key={c.id} conn={c} label={c.name.slice(folder.length + 1)} depth={1} onEdit={onEdit} />
                ))}
            </div>
          )
        })}
      </nav>
    </aside>
  )
}

export function StatusDot({ connId }: { connId: string }) {
  const tree = useApp((s) => s.trees[connId])
  const [color, title] = tree?.error
    ? ['bg-destructive', 'Could not connect']
    : tree?.loading
      ? ['animate-pulse bg-muted-foreground', 'Connecting']
      : tree?.nodes
        ? ['bg-[#3ecf8e]', 'Connected']
        : ['bg-input', 'Not opened yet']
  return <span className={cn('size-1.5 shrink-0 rounded-full', color)} title={title} />
}

function ConnNode({
  conn,
  label,
  depth,
  onEdit,
}: {
  conn: Conn
  label: string
  depth: number
  onEdit: (c: Conn) => void
}) {
  const key = `c:${conn.id}`
  const open = useApp((s) => s.expanded.includes(key))
  const active = useApp((s) => activeConn(s)?.id === conn.id)
  const tabs = useApp((s) => s.tabs)
  const selected = useApp((s) => s.active)
  const queries = tabs.filter((t) => t.connId === conn.id)
  return (
    <div className="mb-3" style={{ paddingLeft: depth * 12 }}>
      <div className="group flex items-center rounded-lg hover:bg-muted">
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={`Queries in ${conn.name}`}
          aria-expanded={open}
          onClick={() => (queries.length ? toggleExpanded(key) : selectConnection(conn))}
        >
          {open ? <ChevronDown /> : <ChevronRight />}
        </Button>
        <button
          type="button"
          className={cn(row, 'min-w-0 flex-1 px-0 font-medium', active && 'font-semibold')}
          title={conn.name}
          onClick={() => selectConnection(conn)}
        >
          <KindIcon kind={conn.kind} />
          <span className="truncate">{label}</span>
          {conn.readOnly && <Lock className="size-3 shrink-0" aria-label="read-only" />}
          <StatusDot connId={conn.id} />
        </button>
        <Button
          variant="ghost"
          size="icon-xs"
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          title="Edit connection"
          aria-label={`Edit ${conn.name}`}
          onClick={() => onEdit(conn)}
        >
          <Pencil />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          title="New query"
          aria-label={`New query in ${conn.name}`}
          onClick={() => newTab(conn)}
        >
          <Plus />
        </Button>
      </div>
      {open &&
        queries.map((t) => {
          const dirty = Object.values(t.pending).some((p) => pendingCount(p) > 0)
          const label = queryTitle(t)
          const close = () => {
            if (t.running) return
            const saved = !!t.savedRuns?.length
            const warning =
              saved && dirty
                ? 'Close this query, delete its saved runs and discard unsaved result edits?'
                : saved
                  ? 'Close this query and delete its saved runs?'
                  : 'Discard unsaved changes in the results?'
            if ((!saved && !dirty) || confirm(warning)) closeTab(t.id)
          }
          return (
            <div
              key={t.id}
              className={cn(
                'group my-1 flex items-center rounded-xl pr-1 pl-2 text-[13px]',
                selected === t.id
                  ? 'bg-highlight font-semibold text-highlight-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              <button
                type="button"
                aria-current={selected === t.id ? 'page' : undefined}
                title={t.text.slice(0, 500) || label}
                className="flex h-9 min-w-0 flex-1 items-center gap-2 px-2"
                onClick={() => activateTab(t.id)}
                onDoubleClick={() => document.querySelector<HTMLInputElement>('#query-name')?.select()}
                onAuxClick={(e) => {
                  if (e.button === 1) close()
                }}
              >
                <FileCode2 className="size-3.5 shrink-0" />
                <span className="truncate">{label}</span>
                {t.db && <span className="ml-auto max-w-20 truncate text-[10px]">{t.db}</span>}
                {(dirty || t.running) && (
                  <span
                    className={cn('size-1.5 shrink-0 rounded-full bg-current', t.running && 'animate-pulse')}
                    title={t.running ? 'Running' : 'Unsaved changes'}
                  />
                )}
              </button>
              <Button
                size="icon-xs"
                variant="ghost"
                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                disabled={t.running}
                aria-label={`Close ${label}`}
                onClick={close}
              >
                <X />
              </Button>
            </div>
          )
        })}
    </div>
  )
}

export function Explorer({ conn }: { conn: Conn }) {
  const tree = useApp((s) => s.trees[conn.id])
  const [filter, setFilter] = useState('')
  const term = filter.trim().toLowerCase()
  useEffect(() => {
    if (!tree) void loadTree(conn)
  }, [tree, conn])
  const activeObject = useApp((s) => s.activeObject)

  // Keep details independent. Closing another table above the pointer would
  // move the next click onto a different row, even in a list too short to scroll.
  const [details, setDetails] = useState<string[]>([])

  // A command palette selection can be outside the current filter or viewport.
  useEffect(() => {
    if (!activeObject || !tree?.nodes) return
    const selector = `[data-tree-key="${CSS.escape(activeObject)}"]`
    if (!document.querySelector(selector)) setFilter('')
    setDetails((keys) => (keys.includes(activeObject) ? keys : [...keys, activeObject]))
    const frame = requestAnimationFrame(() => {
      document.querySelector(selector)?.scrollIntoView({ block: 'nearest' })
      setActiveObject(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [activeObject, tree?.nodes])

  const groups = term
    ? tree?.nodes
        ?.map((g) => ({ ...g, children: g.children?.filter((n) => n.name.toLowerCase().includes(term)) }))
        .filter((g) => g.children?.length)
    : tree?.nodes
  return (
    <aside
      aria-label="Schema"
      className="flex h-full w-60 shrink-0 flex-col gap-2 rounded-[19px] bg-card p-3 shadow-xs max-[1180px]:absolute max-[1180px]:right-0 max-[1180px]:z-20 max-[1180px]:shadow-xl"
    >
      <div className="flex items-center gap-1 pl-2">
        <span className="flex-1 truncate font-display text-lg font-semibold" title={conn.name}>
          Schema
        </span>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Refresh schema"
          disabled={tree?.loading}
          onClick={() => loadTree(conn)}
        >
          <RefreshCw />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label="Close schema" onClick={() => showExplorer(false)}>
          <X />
        </Button>
      </div>
      <Input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter objects…"
        aria-label="Filter objects"
        className="h-9 rounded-xl border-transparent bg-muted text-xs shadow-none md:text-xs dark:bg-muted"
      />
      <div className="min-h-0 flex-1 overflow-auto text-xs text-muted-foreground [overflow-anchor:none]">
        {tree?.loading && <p>Loading…</p>}
        {tree?.error && <p className="whitespace-pre-wrap break-words text-destructive">{tree.error}</p>}
        {groups?.length === 0 && <p className="p-2">{term ? 'No matching objects' : 'No objects'}</p>}
        {groups?.map((group) => (
          <GroupNode
            key={group.name}
            conn={conn}
            group={group}
            filtering={!!term}
            details={details}
            setDetails={setDetails}
          />
        ))}
      </div>
      <p className="text-center text-[11px] text-muted-foreground">Double-click to open a query</p>
    </aside>
  )
}

function GroupNode({
  conn,
  group,
  filtering,
  details,
  setDetails,
}: {
  conn: Conn
  group: TreeNode
  filtering: boolean
  details: string[]
  setDetails: React.Dispatch<React.SetStateAction<string[]>>
}) {
  const key = `g:${conn.id}:${group.name}`
  const open = useApp((s) => s.expanded.includes(key)) || filtering
  const children = group.children ?? []
  // A sticky header can move away from the pointer if the first click of
  // a double-click collapses it. Only defer closing, never opening.
  const closing = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const timers = closing.current
    return () => {
      for (const timer of timers.values()) clearTimeout(timer)
    }
  }, [])

  function inspect(key: string, open: boolean) {
    clearTimeout(closing.current.get(key))
    closing.current.delete(key)
    if (open) {
      setDetails((keys) => (keys.includes(key) ? keys : [...keys, key]))
    } else {
      closing.current.set(
        key,
        setTimeout(() => {
          closing.current.delete(key)
          setDetails((keys) => keys.filter((k) => k !== key))
        }, 280),
      )
    }
  }

  return (
    <div>
      <button
        type="button"
        className={cn(row, 'text-muted-foreground hover:text-foreground')}
        style={{ paddingLeft: 8 }}
        aria-expanded={open}
        disabled={filtering}
        onClick={() => toggleExpanded(key)}
      >
        {open ? <ChevronDown className="size-3 shrink-0" /> : <ChevronRight className="size-3 shrink-0" />}
        <span className="truncate">{group.name}</span>
        <span className="ml-auto text-[11px]">{children.length}</span>
      </button>
      {open &&
        children.map((child) => {
          const ckey = objectKey(conn, group.name, child.name)
          const on = details.includes(ckey)
          return (
            <div key={ckey}>
              <button
                type="button"
                data-tree-key={ckey}
                aria-expanded={on}
                title="Click to inspect, double-click to open or resume a preview"
                className={cn(
                  row,
                  on
                    ? 'sticky top-0 z-10 bg-accent font-semibold text-accent-foreground hover:bg-accent'
                    : 'text-muted-foreground hover:text-foreground',
                )}
                style={{ paddingLeft: 10 }}
                onClick={(event) => {
                  if (event.detail > 1) return
                  inspect(ckey, !on)
                }}
                onDoubleClick={() => {
                  inspect(ckey, true)
                  queryObject(conn, group, child)
                }}
              >
                <KindIcon kind={child.kind} active={on} />
                <span className="truncate">{child.name}</span>
              </button>
              {on && <ObjectDetails conn={conn} node={child} />}
            </div>
          )
        })}
    </div>
  )
}

function ObjectDetails({ conn, node }: { conn: Conn; node: TreeNode }) {
  const input = { id: conn.id, object: node.object ?? node.name, database: node.database ?? '' }
  const q = useQuery({ queryKey: ['describe', input], queryFn: () => api.connections.describe(input) })
  if (q.error) return <p className="break-words px-2 text-destructive">{q.error.message}</p>
  if (!q.data) return <p className="p-2">Loading…</p>
  return (
    <div className="my-1 ml-4 max-h-60 overflow-auto border-l bg-card py-1 pl-3">
      {q.data.results.map((result, i) => (
        <section key={result.title ?? String(i)} className="mb-2 last:mb-0">
          <p className="font-medium text-foreground">{result.title}</p>
          {result.error || result.message}
          <table className="min-w-full text-left text-[11px]">
            <thead>
              <tr>
                {result.columns.map((c) => (
                  <th key={c.name} className="pr-3 font-medium">
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((values, index) => (
                <tr key={index}>
                  {result.columns.map((c, j) => (
                    <td
                      key={c.name}
                      className="whitespace-nowrap py-1 pr-3 first:text-foreground last:text-right last:font-mono"
                    >
                      {String(values[j] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  )
}
