import { cn } from 'cn'
import { History, Lock, Play, Square } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import type { Conn } from '@/lib/api'
import {
  activeConn,
  cancelRun,
  hasDbSelect,
  inspectRun,
  openDialog,
  type QTab,
  queryTitle,
  rowLimits,
  runQuery,
  setDatabase,
  setLimit,
  timelineRuns,
  updateTab,
  useApp,
} from '@/lib/state'
import { currentText, QueryEditor, wholeText } from './editor'
import { HistoryDialog } from './history-dialog'
import { Results } from './results'
import { Runs } from './runs'
import { StatusDot } from './sidebar'
import { TransferDialog } from './transfer-dialog'
import { Welcome } from './welcome'

function run(mode: 'block' | 'all' | 'explain', analyze = false) {
  const s = useApp.getState()
  const tab = s.tabs.find((t) => t.id === s.active)
  if (!tab) return
  const text = mode === 'all' ? wholeText() : currentText()
  void runQuery(tab, text, { explain: mode === 'explain', analyze })
}

export function Workspace({ onAdd }: { onAdd: () => void }) {
  const tab = useApp((s) => s.tabs.find((t) => t.id === s.active))
  const conn = useApp((s) => activeConn(s))
  const dialog = useApp((s) => s.dialog)
  const firstRun = useApp((s) => s.loaded && !s.loadError && s.conns.length === 0)
  const [analyze, setAnalyze] = useState(false)

  if (firstRun) return <Welcome onAdd={onAdd} />

  return (
    <div className="flex h-full min-w-0 flex-col">
      <div className="min-h-0 flex-1">
        <ResizablePanelGroup orientation="vertical" id="altivola-db-editor">
          <ResizablePanel defaultSize="45%" minSize="202px">
            <div className="flex h-full flex-col overflow-hidden rounded-[19px] bg-card shadow-xs">
              <TopBar key={tab?.id} tab={tab} conn={conn} />
              <div className="min-h-0 flex-1">
                <QueryEditor onRun={(mode) => run(mode)} />
              </div>
              <EditorBar tab={tab} conn={conn} analyze={analyze} setAnalyze={setAnalyze} />
            </div>
          </ResizablePanel>
          <ResizableHandle className="h-3! bg-transparent" />
          <ResizablePanel minSize="120px">
            <Results />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
      {dialog === 'history' && conn && <HistoryDialog conn={conn} onClose={() => openDialog(null)} />}
      {dialog === 'transfer' && conn && <TransferDialog src={conn} onClose={() => openDialog(null)} />}
    </div>
  )
}

function TopBar({ tab, conn }: { tab: QTab | undefined; conn: Conn | undefined }) {
  const [timeline, setTimeline] = useState(false)
  const runs = tab ? timelineRuns(tab) : []
  const busy = !!tab?.running
  return (
    <div className="@container flex items-center gap-3 border-b px-4 py-3">
      <div className="min-w-0 flex-1">
        {tab ? (
          <input
            key={tab.id}
            id="query-name"
            aria-label="Query name"
            title="Rename query. Clear to resume automatic naming."
            maxLength={96}
            placeholder={queryTitle({ ...tab, title: undefined })}
            value={tab.title ?? ''}
            onChange={(e) => updateTab(tab.id, { title: e.target.value })}
            onBlur={(e) => updateTab(tab.id, { title: e.target.value.trim() })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            className="block w-full truncate rounded-lg px-1 font-display text-[21px] font-semibold tracking-tight placeholder:text-foreground hover:bg-muted focus:bg-card"
          />
        ) : (
          <span className="flex-1 text-sm text-muted-foreground">Select a connection to start</span>
        )}
        {conn && (
          <span
            className="mt-0.5 flex min-w-0 items-center gap-1.5 px-1 text-[11px] text-muted-foreground"
            title={conn.readOnly ? 'Read-only: writes are refused' : 'Read and write'}
          >
            <StatusDot connId={conn.id} />
            <span className="truncate">
              {conn.name} ·{' '}
              {
                {
                  postgres: 'PostgreSQL',
                  mysql: 'MySQL',
                  sqlite: 'SQLite',
                  mongo: 'MongoDB',
                  sqlserver: 'SQL Server',
                  redis: 'Redis',
                  d1: 'D1',
                  s3: 'S3',
                }[conn.kind]
              }
            </span>
            {conn.readOnly && <Lock className="size-3 shrink-0" aria-label="read-only" />}
          </span>
        )}
      </div>
      {tab && (
        <>
          {runs.length > 1 && (
            <fieldset className="hidden min-w-0 shrink-0 items-center @[540px]:flex">
              <legend className="sr-only">Jump to a recent run</legend>
              {runs
                .slice(0, 6)
                .reverse()
                .map((entry) => {
                  const failed = entry.results.some((result) => result.error)
                  const saved = tab.savedRuns?.some((run) => run.number === entry.number)
                  const description = `Run #${entry.number}${failed ? ', failed' : ''}${saved ? ', saved' : ''}`
                  return (
                    <button
                      key={entry.number}
                      type="button"
                      title={description}
                      aria-label={description}
                      onClick={() => inspectRun(tab.id, entry.number)}
                      className="group grid h-8 w-4 place-items-center rounded-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-ring"
                    >
                      <span
                        className={cn(
                          'h-3 w-1 rounded-full bg-border group-hover:bg-muted-foreground',
                          failed ? 'bg-destructive' : (saved || entry === runs[0]) && 'h-4 bg-primary/65',
                        )}
                      />
                    </button>
                  )
                })}
            </fieldset>
          )}
          <Button variant="ghost" size="sm" onClick={() => setTimeline(true)}>
            Runs {runs.length || ''}
          </Button>
          {timeline && <Runs key={tab.id} tab={tab} onClose={() => setTimeline(false)} />}
        </>
      )}
      {busy && tab ? (
        <Button size="sm" variant="destructive" onClick={() => cancelRun(tab.id)}>
          <Square /> Cancel
        </Button>
      ) : (
        <Button
          size="sm"
          variant="highlight"
          className="h-9 px-4! text-[13px]"
          disabled={!conn}
          onClick={() => run('block')}
          title="Run the selection or the block at the cursor"
        >
          <Play className="fill-current" /> Run <span className="font-medium opacity-60">{mac ? '⌘↵' : 'Ctrl ↵'}</span>
        </Button>
      )}
    </div>
  )
}

const mac = /Mac|iPhone|iPad/.test(navigator.platform)

function EditorBar(props: {
  tab: QTab | undefined
  conn: Conn | undefined
  analyze: boolean
  setAnalyze: (v: boolean) => void
}) {
  const { tab, conn, analyze, setAnalyze } = props
  const limit = useApp((s) => s.limit)
  const tree = useApp((s) => (conn ? s.trees[conn.id] : undefined))
  const busy = !!tab?.running
  const canDump = conn?.kind === 'postgres' || conn?.kind === 'mongo'
  const dbNames = tree?.nodes?.map((n) => n.name) ?? []
  if (tab?.db && !dbNames.includes(tab.db)) dbNames.push(tab.db)
  const select = 'h-6 rounded-lg bg-muted px-1.5 text-xs'

  return (
    <div className="flex shrink-0 items-center gap-1 overflow-x-auto px-3 py-2 text-xs text-muted-foreground">
      {conn && hasDbSelect(conn) && (
        <select
          value={tab?.db ?? ''}
          onChange={(e) => setDatabase(e.target.value)}
          title={conn.kind === 'redis' ? 'Redis database' : 'MongoDB database'}
          className={cn(select, 'mr-1')}
        >
          <option value="">(database from URL)</option>
          {dbNames.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      )}
      <Button
        size="xs"
        variant="ghost"
        disabled={!conn || busy}
        onClick={() => run('all')}
        title={`Run the whole editor (${mac ? '⌘⇧↵' : 'Ctrl+Shift+Enter'})`}
      >
        Run all
      </Button>
      <Button
        size="xs"
        variant="ghost"
        disabled={!conn || busy || conn.kind === 'redis' || conn.kind === 's3'}
        onClick={() => run('explain', analyze)}
      >
        Explain
      </Button>
      <Label
        className="gap-1.5 px-1 text-xs font-normal text-muted-foreground"
        title="Run the statement for real timings (Postgres, MySQL and SQL Server roll it back)"
      >
        <Checkbox checked={analyze} onCheckedChange={(v) => setAnalyze(v === true)} /> analyze
      </Label>
      <span className="flex-1" />
      <Label className="gap-1.5 px-1 text-xs font-normal text-muted-foreground">
        Limit
        <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} className={select}>
          {rowLimits.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </Label>
      <Button size="xs" variant="ghost" disabled={!conn} onClick={() => openDialog('history')}>
        <History /> History
      </Button>
      <Button
        size="xs"
        variant="ghost"
        className="disabled:hidden"
        disabled={!canDump}
        onClick={() => openDialog('transfer')}
        title={
          conn && !canDump
            ? 'Dump and import work for Postgres and MongoDB'
            : 'Copy this database into another connection, dump it to a file, or import a dump'
        }
      >
        Dump / Import
      </Button>
    </div>
  )
}
