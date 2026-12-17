// App state: connections, object trees, query tabs and their results.
//
// Each query tab is its own console: a connection, a database (MongoDB and
// Redis), the editor text and the last results. Text and connection survive
// reloads, along with any run previews the user explicitly saves.

import { toast } from 'sonner'
import { create } from 'zustand'
import { captureRun, type Run } from './analysis'
import { api, type Cell, type Conn, message, type Result, type TreeNode } from './api'
import { storage } from './storage'

/** Grid edits waiting for Submit, per result. Keys of upd/del are row indexes, of the inner maps column indexes. */
export type Change = { value: Cell; text: string; wire: Cell }
export type Pending = {
  upd: Record<number, Record<number, Change>>
  del: Record<number, true>
  ins: Record<number, Change>[]
}

export type QTab = {
  id: string
  connId: string
  db: string
  text: string
  title?: string
  autoTitle?: string
  used?: number
  archivedAt?: number
  pinned?: boolean
  lastRun?: { at: number; status: 'success' | 'failed' | 'canceled' }
  results: Result[]
  rtab: number
  totalMs?: number
  runs?: Run[]
  savedRuns?: Run[]
  lastQuery?: string
  running?: boolean
  pending: Record<number, Pending>
}

type TreeState = { loading?: boolean; nodes?: TreeNode[]; error?: string }

type SavedTab = Pick<
  QTab,
  'id' | 'connId' | 'db' | 'text' | 'title' | 'autoTitle' | 'used' | 'archivedAt' | 'pinned' | 'lastRun'
>

type State = {
  conns: Conn[]
  loaded: boolean
  loadError?: string
  trees: Record<string, TreeState>
  expanded: string[]
  collapsed: string[]
  tabs: QTab[]
  active: string | null
  explorer: boolean
  rightPane: 'schema' | 'execution'
  inspectedRun?: { tabId: string; number: number }
  activeObject: string | null
  dialog: 'history' | 'transfer' | null
  limit: number
  editorFontSize: number
  zoom: number
  queryTimeouts: Record<string, number>
  view: 'grid' | 'json'
}

export const useApp = create<State>(() => ({
  conns: [],
  loaded: false,
  trees: {},
  expanded: storage.get<string[]>('expanded', []),
  collapsed: storage.get<string[]>('collapsed', []),
  tabs: storage.get<SavedTab[]>('qtabs', []).map((t) => ({
    ...t,
    results: [],
    rtab: 0,
    pending: {},
    savedRuns: storage.get<Run[]>(savedRunsKey(t.id), []),
  })),
  active: storage.get<string | null>('qtab', null),
  explorer: storage.get('explorer', window.innerWidth >= 1180),
  rightPane: 'schema',
  activeObject: null,
  dialog: null,
  limit: storage.get('limit', 500),
  editorFontSize: storage.get('editor-font-size', 13),
  zoom: storage.get('app-zoom', 100),
  queryTimeouts: storage.get('query-timeouts', {}),
  view: 'grid',
}))

const set = useApp.setState
const get = useApp.getState

function saveTabs() {
  const { tabs, active } = get()
  storage.set(
    'qtabs',
    tabs.map(({ id, connId, db, text, title, autoTitle, used, archivedAt, pinned, lastRun }) => ({
      id,
      connId,
      db,
      text,
      title,
      autoTitle,
      used,
      archivedAt,
      pinned,
      lastRun,
    })),
  )
  storage.set('qtab', active)
}

function savedRunsKey(id: string) {
  return `saved-runs.${id}`
}

export function timelineRuns(tab: QTab) {
  const recent = tab.runs ?? []
  const numbers = new Set(recent.map((run) => run.number))
  return [...recent, ...(tab.savedRuns ?? []).filter((run) => !numbers.has(run.number))].sort(
    (a, b) => b.number - a.number,
  )
}

export function toggleSavedRun(id: string, run: Run) {
  const tab = get().tabs.find((t) => t.id === id)
  if (!tab) return
  const saved = tab.savedRuns ?? []
  const removing = saved.some((r) => r.number === run.number)
  const next = removing ? saved.filter((r) => r.number !== run.number) : [...saved, run]
  if (!storage.set(savedRunsKey(id), next)) {
    toast.error('Could not update saved runs. Local storage may be full or unavailable.')
    return
  }
  updateTab(id, { savedRuns: next })
  toast(removing ? 'Removed saved run' : 'Run saved on this device')
}

export const tabId = () => Math.random().toString(36).slice(2, 10)

export function activeTab(s: State = get()): QTab | undefined {
  return s.tabs.find((t) => t.id === s.active)
}

export function activeConn(s: State = get()): Conn | undefined {
  const t = activeTab(s)
  return t && s.conns.find((c) => c.id === t.connId)
}

/** MongoDB and Redis pick their database per tab; SQL names it in the query. */
export const hasDbSelect = (c: Conn | undefined) => c?.kind === 'mongo' || c?.kind === 'redis'

export function updateTab(id: string, patch: Partial<QTab> | ((t: QTab) => Partial<QTab>)) {
  set((s) => ({
    tabs: s.tabs.map((t) => (t.id === id ? { ...t, ...(typeof patch === 'function' ? patch(t) : patch) } : t)),
  }))
  if (
    typeof patch === 'function' ||
    'text' in patch ||
    'title' in patch ||
    'autoTitle' in patch ||
    'db' in patch ||
    'used' in patch ||
    'pinned' in patch ||
    'lastRun' in patch
  )
    saveTabs()
}

export async function loadConnections() {
  try {
    const conns = await api.connections.list()
    set((s) => {
      // Tabs of deleted connections go away.
      const tabs = s.tabs.filter((t) => conns.some((c) => c.id === t.connId))
      for (const tab of s.tabs) {
        if (!conns.some((c) => c.id === tab.connId)) storage.remove(savedRunsKey(tab.id))
      }
      const openTabs = tabs.filter((t) => !t.archivedAt)
      const active = openTabs.some((t) => t.id === s.active) ? s.active : (openTabs.at(-1)?.id ?? null)
      return { conns, tabs, active, loaded: true, loadError: undefined }
    })
    saveTabs()
    const c = activeConn()
    if (c && !get().trees[c.id]) void loadTree(c)
  } catch (e) {
    set({ loaded: true, loadError: message(e) })
  }
}

export async function loadTree(conn: Conn) {
  set((s) => ({ trees: { ...s.trees, [conn.id]: { loading: true } } }))
  let next: TreeState
  try {
    next = { nodes: await api.connections.tree({ id: conn.id }) }
  } catch (e) {
    next = { error: message(e) }
  }
  set((s) => ({ trees: { ...s.trees, [conn.id]: next } }))
}

export function toggleExpanded(key: string, open?: boolean) {
  set((s) => {
    const has = s.expanded.includes(key)
    const want = open ?? !has
    if (want === has) return {}
    const expanded = want ? [...s.expanded, key] : s.expanded.filter((k) => k !== key)
    storage.set('expanded', expanded)
    return { expanded }
  })
}

export function toggleFolder(key: string) {
  set((s) => {
    const collapsed = s.collapsed.includes(key) ? s.collapsed.filter((k) => k !== key) : [...s.collapsed, key]
    storage.set('collapsed', collapsed)
    return { collapsed }
  })
}

export function queryTitle(tab: QTab) {
  return (
    tab.title?.trim() ||
    tab.autoTitle ||
    tab.text
      .trim()
      .split(/\r?\n/, 1)[0]
      ?.replace(/^(--|\/\/)\s*/, '')
      .slice(0, 96) ||
    'New query'
  )
}

export function showExplorer(explorer: boolean) {
  storage.set('explorer', explorer)
  set({ explorer })
}

export function openSchema() {
  set({ rightPane: 'schema' })
  showExplorer(true)
}

export function inspectRun(tabId: string, number: number) {
  set({ rightPane: 'execution', inspectedRun: { tabId, number } })
  showExplorer(true)
}

export function setRightPane(rightPane: State['rightPane']) {
  set({ rightPane, inspectedRun: undefined })
}

export function activateTab(id: string) {
  const tab = get().tabs.find((t) => t.id === id)
  if (!tab) return
  set((s) => ({
    active: id,
    tabs: s.tabs.map((t) => (t.id === id ? { ...t, archivedAt: undefined, used: Date.now() } : t)),
  }))
  saveTabs()
  const c = activeConn()
  if (c && !get().trees[c.id]) void loadTree(c)
}

export function newTab(conn: Conn, text = '', database?: string, title?: string) {
  const cur = activeTab()
  const tab: QTab = {
    id: tabId(),
    connId: conn.id,
    db: database ?? (cur && cur.connId === conn.id ? cur.db : ''),
    text,
    title,
    results: [],
    rtab: 0,
    pending: {},
    used: Date.now(),
  }
  set((s) => ({ tabs: [...s.tabs, tab], active: tab.id }))
  saveTabs()
  toggleExpanded(`c:${conn.id}`, true)
  if (!get().trees[conn.id]) void loadTree(conn)
  return tab
}

function nextOpenQuery(tabs: QTab[], current: QTab) {
  return (
    tabs
      .filter((tab) => !tab.archivedAt && tab.id !== current.id)
      .sort(
        (a, b) =>
          Number(b.connId === current.connId) - Number(a.connId === current.connId) || (b.used ?? 0) - (a.used ?? 0),
      )[0]?.id ?? null
  )
}

export function archiveTab(id: string) {
  const state = get()
  const tab = state.tabs.find((t) => t.id === id)
  if (!tab || tab.archivedAt || tab.running) return
  if (Object.values(tab.pending).some(pendingCount)) {
    toast.error('Submit or revert pending grid edits before archiving.')
    return
  }
  set({
    tabs: state.tabs.map((t) => (t.id === id ? { ...t, archivedAt: Date.now() } : t)),
    active: state.active === id ? nextOpenQuery(state.tabs, tab) : state.active,
  })
  saveTabs()
}

export function closeTab(id: string) {
  const state = get()
  const tab = state.tabs.find((t) => t.id === id)
  if (!tab || tab.running) return
  const tabs = state.tabs.filter((t) => t.id !== id)
  const active = state.active === id ? nextOpenQuery(tabs, tab) : state.active
  set({ tabs, active })
  saveTabs()
  storage.remove(savedRunsKey(id))
}

/** Shows a query tab of conn, opening one when it has none, and expands it in the tree. */
export function selectConnection(conn: Conn, { expand = true } = {}) {
  const cur = activeTab()
  if (!cur || cur.connId !== conn.id) {
    const mine = get()
      .tabs.filter((t) => t.connId === conn.id && !t.archivedAt)
      .sort((a, b) => (b.used ?? 0) - (a.used ?? 0))[0]
    if (mine) activateTab(mine.id)
    else newTab(conn)
  }
  const key = `c:${conn.id}`
  if (expand) toggleExpanded(key, true)
  if (get().expanded.includes(key) && !get().trees[conn.id]) void loadTree(conn)
}

export function setDatabase(name: string) {
  const t = activeTab()
  if (t) updateTab(t.id, { db: name })
}

export function setLimit(limit: number) {
  storage.set('limit', limit)
  set({ limit })
}

export const rowLimits = [100, 500, 1000, 5000, 20000]

export function setEditorFontSize(editorFontSize: number) {
  storage.set('editor-font-size', editorFontSize)
  set({ editorFontSize })
}

export const zoomLevels = [75, 80, 90, 100, 110, 125, 150]

export function setZoom(zoom: number) {
  storage.set('app-zoom', zoom)
  set({ zoom })
}

export function setQueryTimeout(connId: string, seconds: number) {
  const queryTimeouts = { ...get().queryTimeouts }
  if (seconds) queryTimeouts[connId] = seconds
  else delete queryTimeouts[connId]
  storage.set('query-timeouts', queryTimeouts)
  set({ queryTimeouts })
}

export function pendingCount(p: Pending | undefined): number {
  if (!p) return 0
  const upd = Object.keys(p.upd).filter((k) => !p.del[Number(k)]).length
  return upd + Object.keys(p.del).length + p.ins.length
}

/** Shows results in a tab, opening the first failed statement or the last one. */
/**
 * Shows results in a tab, opening the first error, or else `open` (default:
 * the last result, which is the last statement of a script).
 */
export function showResults(tabId: string, results: Result[], totalMs?: number, open?: number) {
  const firstError = results.findIndex((r) => r.error)
  updateTab(tabId, {
    results,
    rtab: firstError >= 0 ? firstError : (open ?? Math.max(results.length - 1, 0)),
    totalMs,
    pending: {},
  })
}

const running = new Map<string, AbortController>()

export function cancelRun(tabId: string) {
  running.get(tabId)?.abort()
}

/** Runs query in a tab. explain asks for the plan instead. */
export async function runQuery(
  tab: QTab,
  query: string,
  { explain = false, analyze = false, keepPending = false } = {},
) {
  const conn = get().conns.find((c) => c.id === tab.connId)
  if (!conn || tab.archivedAt || running.has(tab.id)) return
  if (!query.trim()) {
    toast('Nothing to run')
    return
  }
  const dirty = Object.values(tab.pending).some((p) => pendingCount(p) > 0)
  if (dirty && !keepPending && !confirm('Discard the unsaved changes in the results?')) return
  const ctrl = new AbortController()
  running.set(tab.id, ctrl)
  updateTab(tab.id, { running: true, used: Date.now() })
  const start = performance.now()
  const timeoutSeconds = get().queryTimeouts[conn.id] ?? 0
  let timedOut = false
  const timer =
    timeoutSeconds > 0
      ? window.setTimeout(() => {
          timedOut = true
          ctrl.abort()
        }, timeoutSeconds * 1000)
      : undefined
  let results: Result[]
  const database = hasDbSelect(conn) ? tab.db : ''
  try {
    if (explain) {
      results = (await api.connections.explain({ id: conn.id, query, database, analyze }, { signal: ctrl.signal }))
        .results
    } else {
      const response = await api.connections.query(
        { id: conn.id, query, database, limit: get().limit, title: tab.title?.trim().slice(0, 96) },
        { signal: ctrl.signal },
      )
      results = response.results
      updateTab(tab.id, { lastQuery: query, autoTitle: response.title })
    }
  } catch (e) {
    results = [
      {
        error: timedOut ? `Request timed out after ${timeoutSeconds}s` : message(e),
        statement: query,
        columns: [],
        rows: [],
        affected: 0,
        truncated: false,
        ms: 0,
      },
    ]
  } finally {
    window.clearTimeout(timer)
    running.delete(tab.id)
    updateTab(tab.id, { running: false })
  }
  const ms = Math.round(performance.now() - start)
  const current = get().tabs.find((t) => t.id === tab.id)
  if (!current) return
  const lastSavedNumber = Math.max(0, ...(current.savedRuns ?? []).map((r) => r.number))
  showResults(tab.id, results, ms)
  updateTab(tab.id, {
    lastRun: {
      at: Date.now(),
      status: timedOut
        ? 'failed'
        : ctrl.signal.aborted
          ? 'canceled'
          : results.some((r) => r.error)
            ? 'failed'
            : 'success',
    },
    runs: captureRun(
      current.runs ?? [],
      query,
      database,
      explain ? (analyze ? 'Analyze' : 'Explain') : 'Query',
      ms,
      results,
      lastSavedNumber,
    ),
  })
}

export function setActiveObject(key: string | null) {
  set({ activeObject: key })
}

export function openDialog(dialog: State['dialog']) {
  set({ dialog })
}

export function setView(view: 'grid' | 'json') {
  set({ view })
}

export function forgetTree(id: string) {
  set((s) => {
    const trees = { ...s.trees }
    delete trees[id]
    return { trees }
  })
}

export function setConns(conns: Conn[]) {
  set({ conns })
}
