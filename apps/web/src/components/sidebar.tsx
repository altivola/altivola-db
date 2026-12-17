import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import {
  Activity as ActivityIcon,
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronRight,
  Database,
  FileCode2,
  Lock,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Settings2,
  Table2,
  Trash2,
} from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { api, type Conn, type TreeNode } from '@/lib/api'
import {
  activateTab,
  activeConn,
  archiveTab,
  closeTab,
  hasDbSelect,
  loadTree,
  newTab,
  openSchema,
  pendingCount,
  type QTab,
  queryTitle,
  runQuery,
  selectConnection,
  setActiveObject,
  toggleExpanded,
  toggleFolder,
  updateTab,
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
    (t) => !t.archivedAt && t.connId === conn.id && t.db === db && (t.id === active ? wholeText() : t.text) === q,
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
  openSchema()
  setActiveObject(objectKey(conn, group.name, child.name))
}

const row =
  'flex h-8 w-full cursor-pointer select-none items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-accent'

export function Sidebar({
  onAdd,
  onEdit,
  onNewQuery,
  onSettings,
  onActivity,
}: {
  onAdd: () => void
  onEdit: (c: Conn) => void
  onNewQuery: () => void
  onSettings: () => void
  onActivity: () => void
}) {
  const conns = useApp((s) => s.conns)
  const collapsed = useApp((s) => s.collapsed)
  const tabs = useApp((s) => s.tabs)
  const loaded = useApp((s) => s.loaded)
  const loadError = useApp((s) => s.loadError)
  const active = useApp((s) => s.active)
  const conn = useApp(activeConn)
  const [now, setNow] = useState(Date.now)
  const [archivesOpen, setArchivesOpen] = useState(false)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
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

  const queriesByConnection = new Map<string, QTab[]>()
  const archived = tabs.filter((tab) => tab.archivedAt).sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0))
  for (const tab of tabs.filter((tab) => !tab.archivedAt).sort((a, b) => (b.used ?? 0) - (a.used ?? 0))) {
    const queries = queriesByConnection.get(tab.connId) ?? []
    queries.push(tab)
    queriesByConnection.set(tab.connId, queries)
  }
  const lastUsed = (conn: Conn) => queriesByConnection.get(conn.id)?.[0]?.used ?? 0

  // The first connection encountered in each folder determines its position.
  const folders = new Map<string, Conn[]>()
  for (const c of [...conns].sort((a, b) => lastUsed(b) - lastUsed(a))) {
    const slash = c.name.indexOf('/')
    const folder = slash > 0 ? c.name.slice(0, slash) : ''
    folders.set(folder, [...(folders.get(folder) ?? []), c])
  }

  return (
    <aside className="flex h-full flex-col bg-background">
      <div className="flex items-center justify-between gap-2 px-2 pt-2 pb-3">
        <span className="font-display text-lg font-semibold">Queries</span>
        <div className="flex items-center gap-0.5">
          {conns.length > 0 && (
            <Button size="xs" variant="ghost" onClick={onNewQuery}>
              <Plus /> New query
            </Button>
          )}
          <Button
            size={conns.length ? 'icon-xs' : 'xs'}
            variant="ghost"
            title="New connection"
            aria-label="New connection"
            onClick={onAdd}
          >
            <Database />
            {!conns.length && 'Connect'}
          </Button>
        </div>
      </div>
      <nav className="min-h-0 flex-1 overflow-auto px-1 pb-4" aria-label="Queries by connection">
        {loadError && <p className="px-2 text-xs text-destructive">{loadError}</p>}
        {loaded && !conns.length && !loadError && (
          <p className="px-2 text-xs text-muted-foreground">No connections yet. Click Connect to add one.</p>
        )}
        {[...folders].map(([folder, list]) => {
          if (!folder) {
            return list.map((c) => (
              <ConnNode
                key={c.id}
                conn={c}
                label={c.name}
                queries={queriesByConnection.get(c.id) ?? []}
                now={now}
                onEdit={onEdit}
              />
            ))
          }
          const key = `f:${folder}`
          const open = !collapsed.includes(key)
          return (
            <div key={key} className="mb-1.5">
              <button
                type="button"
                className={cn(
                  row,
                  'h-9 rounded-lg px-2.5 text-xs font-semibold tracking-wide uppercase',
                  open ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
                onClick={() => toggleFolder(key)}
                aria-expanded={open}
              >
                {open ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />}
                <span className="truncate">{folder}</span>
                <span className="ml-auto shrink-0 text-[11px] font-medium tabular-nums tracking-normal text-muted-foreground">
                  {list.length}
                </span>
              </button>
              {open && (
                <div className="mt-1 space-y-0.5">
                  {list.map((c) => (
                    <ConnNode
                      key={c.id}
                      conn={c}
                      label={c.name.slice(folder.length + 1)}
                      queries={queriesByConnection.get(c.id) ?? []}
                      now={now}
                      onEdit={onEdit}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })}
        {archived.length > 0 && (
          <div className="mt-2 border-t border-border pt-2">
            <button
              type="button"
              className={cn(row, 'h-9 font-semibold text-muted-foreground')}
              aria-expanded={archivesOpen}
              onClick={() => setArchivesOpen(!archivesOpen)}
            >
              {archivesOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
              <span>Archived</span>
              <span className="ml-auto text-[11px] tabular-nums">{archived.length}</span>
            </button>
            {archivesOpen &&
              archived.map((tab) => (
                <QueryRow
                  key={tab.id}
                  tab={tab}
                  now={now}
                  connectionName={conns.find((c) => c.id === tab.connId)?.name}
                />
              ))}
          </div>
        )}
      </nav>
      <div className="flex shrink-0 items-center gap-1 border-t px-1 pt-2">
        <Button variant="ghost" size="icon-sm" title="Settings" aria-label="Settings" onClick={onSettings}>
          <Settings2 />
        </Button>
        <Button variant="ghost" size="sm" onClick={onActivity}>
          <ActivityIcon /> Query activity
        </Button>
      </div>
    </aside>
  )
}

export function StatusDot({ connId, className }: { connId: string; className?: string }) {
  const tree = useApp((s) => s.trees[connId])
  const [color, title] = tree?.error
    ? ['bg-destructive', 'Could not connect']
    : tree?.loading
      ? ['animate-pulse bg-muted-foreground', 'Connecting']
      : tree?.nodes
        ? ['bg-[#3ecf8e]', 'Connected']
        : ['bg-input', 'Not opened yet']
  return <span className={cn('size-1.5 shrink-0 rounded-full', color, className)} title={title} />
}

function ConnNode({
  conn,
  label,
  queries,
  now,
  onEdit,
}: {
  conn: Conn
  label: string
  queries: QTab[]
  now: number
  onEdit: (c: Conn) => void
}) {
  const key = `c:${conn.id}`
  const open = useApp((s) => s.expanded.includes(key))
  const active = useApp((s) => activeConn(s)?.id === conn.id)
  const selected = useApp((s) => s.active)
  return (
    <div>
      <div
        className={cn('group relative flex min-h-9 items-center rounded-lg hover:bg-muted', active && 'bg-muted/60')}
      >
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
          className={cn(
            'flex min-h-9 min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-[13px] font-medium',
            active && 'font-semibold',
          )}
          title={conn.name}
          onClick={() => selectConnection(conn)}
        >
          <span className="relative grid size-6 shrink-0 place-items-center">
            <KindIcon kind={conn.kind} />
            <StatusDot connId={conn.id} className="absolute right-0 bottom-0 ring-1 ring-background" />
          </span>
          <span className="line-clamp-2 break-all leading-tight">{label}</span>
          {conn.readOnly && <Lock className="size-3 shrink-0 text-muted-foreground" aria-label="read-only" />}
        </button>
        <Button
          variant="ghost"
          size="icon-xs"
          className="pointer-events-none absolute top-1/2 right-6 -translate-y-1/2 bg-muted text-muted-foreground opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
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
      {open && queries.length > 0 && (
        <div className="mt-0.5 mb-1 ml-5 space-y-0.5 border-l border-border pl-1.5">
          {[...queries]
            .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
            .map((tab) => (
              <QueryRow key={tab.id} tab={tab} selected={selected === tab.id} now={now} />
            ))}
        </div>
      )}
    </div>
  )
}

function QueryRow({
  tab,
  selected,
  now,
  connectionName,
}: {
  tab: QTab
  selected?: boolean
  now: number
  connectionName?: string
}) {
  const archived = !!tab.archivedAt
  const dirty = Object.values(tab.pending).some(pendingCount)
  const label = queryTitle(tab)
  const remove = () => {
    if (window.confirm(`Delete “${label}” and its saved runs?${dirty ? ' Unsaved grid edits will be lost.' : ''}`))
      closeTab(tab.id)
  }
  const lastRun = tab.lastRun
  const status = tab.running
    ? 'Running'
    : lastRun?.status === 'failed'
      ? 'Failed'
      : lastRun
        ? timeSince(lastRun.at, now)
        : ''
  const Icon = tab.pinned && !archived ? Pin : FileCode2
  const actionClass =
    'flex cursor-default items-center gap-2 rounded-md px-2.5 py-1.5 text-xs outline-none data-highlighted:bg-accent data-disabled:opacity-50'

  return (
    <div
      className={cn(
        'group flex items-center rounded-lg pr-1 text-[13px]',
        selected
          ? 'bg-highlight font-semibold text-highlight-foreground'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
      )}
    >
      <button
        type="button"
        aria-current={selected ? 'page' : undefined}
        aria-label={archived ? `Restore ${label}` : undefined}
        title={tab.text.slice(0, 500) || label}
        className={cn('flex min-h-8 min-w-0 flex-1 items-center gap-2 px-2 text-left', archived && 'py-1.5')}
        onClick={() => activateTab(tab.id)}
        onDoubleClick={() => {
          if (!archived) document.querySelector<HTMLInputElement>('#query-name')?.select()
        }}
        onAuxClick={(event) => {
          if (event.button === 1 && !archived) archiveTab(tab.id)
        }}
      >
        <Icon className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block truncate">{label}</span>
          {archived && <span className="block truncate text-[10px]">{connectionName}</span>}
        </span>
        {!archived && (status || tab.db) && (
          <span
            className={cn(
              'max-w-14 shrink-0 truncate text-[10px] tabular-nums',
              !selected && tab.running && 'text-primary',
              !selected && !tab.running && lastRun?.status === 'failed' && 'text-destructive',
            )}
            title={
              status && lastRun && !tab.running
                ? `Last run: ${new Date(lastRun.at).toLocaleString()} (${lastRun.status})`
                : undefined
            }
          >
            {status || tab.db}
          </span>
        )}
        {dirty && <span className="size-1.5 shrink-0 rounded-full bg-current" title="Unsaved grid edits" />}
      </button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={`Actions for ${label}`}
            className="shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={4}
            className="z-50 min-w-36 rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg"
          >
            {archived ? (
              <DropdownMenu.Item className={actionClass} onSelect={() => activateTab(tab.id)}>
                <ArchiveRestore className="size-3.5" /> Restore query
              </DropdownMenu.Item>
            ) : (
              <>
                <DropdownMenu.Item className={actionClass} onSelect={() => updateTab(tab.id, { pinned: !tab.pinned })}>
                  {tab.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                  {tab.pinned ? 'Unpin query' : 'Pin query'}
                </DropdownMenu.Item>
                <DropdownMenu.Item className={actionClass} disabled={tab.running} onSelect={() => archiveTab(tab.id)}>
                  <Archive className="size-3.5" /> Archive query
                </DropdownMenu.Item>
              </>
            )}
            <DropdownMenu.Item className={cn(actionClass, 'text-destructive')} disabled={tab.running} onSelect={remove}>
              <Trash2 className="size-3.5" /> Delete query
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  )
}

function timeSince(at: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000))
  if (!minutes) return 'now'
  if (minutes < 60) return `${minutes}m`
  if (minutes < 1_440) return `${Math.floor(minutes / 60)}h`
  return `${Math.floor(minutes / 1_440)}d`
}

export function Schema({ conn }: { conn: Conn }) {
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
    <>
      <div className="flex items-center gap-1">
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter objects…"
          aria-label="Filter objects"
          className="h-9 rounded-xl border-transparent bg-muted text-xs shadow-none md:text-xs dark:bg-muted"
        />
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Refresh schema"
          disabled={tree?.loading}
          onClick={() => loadTree(conn)}
        >
          <RefreshCw />
        </Button>
      </div>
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
    </>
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
