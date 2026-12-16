import '@/index.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PanelLeft, PanelRight, Search } from 'lucide-react'
import { StrictMode, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CommandPalette } from '@/components/command-palette'
import { ConnDialog } from '@/components/conn-dialog'
import { Explorer, Sidebar } from '@/components/sidebar'
import { ThemeToggle } from '@/components/theme-toggle'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Workspace } from '@/components/workspace'
import type { Conn } from '@/lib/api'
import { activeConn, loadConnections, showExplorer, useApp } from '@/lib/state'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })

const mac = /Mac|iPhone|iPad/.test(navigator.platform)

function App() {
  // undefined: closed, null: a new connection, Conn: editing that one.
  const [editing, setEditing] = useState<Conn | null | undefined>(undefined)
  const conn = useApp(activeConn)
  const explorer = useApp((s) => s.explorer)
  const [queries, setQueries] = useState(true)
  const [palette, setPalette] = useState(false)
  const newConnection = useCallback(() => setEditing(null), [])

  useEffect(() => {
    void loadConnections()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center h-[72px] shrink-0 gap-3 px-5">
        <div className="flex flex-1 items-center gap-2.5">
          <img src="/maskot-melambai.webp" alt="" aria-hidden className="h-[50px] w-9 -rotate-6 object-contain" />
          <span className="font-display text-[25px] font-semibold tracking-tight">Pichy DB</span>
        </div>
        <button
          type="button"
          onClick={() => setPalette(true)}
          className="flex h-9 w-[36%] max-w-[470px] items-center gap-2 rounded-full border bg-card px-4 text-[13px] text-muted-foreground hover:text-foreground"
        >
          <Search className="size-3.5" />
          <span className="truncate">Find queries, tables or commands</span>
          <kbd className="ml-auto rounded-md bg-muted px-1.5 py-1 font-sans text-[11px]">{mac ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <div className="flex flex-1 items-center justify-end gap-2">
          <button
            type="button"
            title="Queries"
            aria-label="Queries"
            aria-expanded={queries}
            onClick={() => setQueries(!queries)}
            className="grid size-8 place-items-center rounded-lg hover:bg-muted aria-[expanded=false]:text-muted-foreground"
          >
            <PanelLeft className="size-4" />
          </button>
          {conn && (
            <button
              type="button"
              aria-expanded={explorer}
              onClick={() => showExplorer(!explorer)}
              title="Schema"
              aria-label="Schema"
              className="grid size-8 place-items-center rounded-lg hover:bg-muted aria-[expanded=false]:text-muted-foreground"
            >
              <PanelRight className="size-4" />
            </button>
          )}
          <ThemeToggle />
        </div>
      </header>
      <div className="relative mx-3.5 mb-3.5 flex min-h-0 flex-1 gap-3">
        <div className="min-w-0 flex-1">
          <ResizablePanelGroup orientation="horizontal" id="altivola-db-layout">
            {queries && (
              <ResizablePanel id="queries" defaultSize="226px" minSize="180px" maxSize="42%">
                <Sidebar onAdd={newConnection} onEdit={(c) => setEditing(c)} />
              </ResizablePanel>
            )}
            {queries && <ResizableHandle className="w-3! bg-transparent" />}
            <ResizablePanel id="workspace" minSize="40%">
              <Workspace onAdd={newConnection} />
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>
        {conn && explorer && <Explorer key={conn.id} conn={conn} />}
      </div>
      <CommandPalette open={palette} onOpenChange={setPalette} onNewConnection={newConnection} />
      {editing !== undefined && <ConnDialog conn={editing ?? undefined} onClose={() => setEditing(undefined)} />}
      <Toaster position="bottom-center" />
    </div>
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('missing #root')

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <App />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
)
