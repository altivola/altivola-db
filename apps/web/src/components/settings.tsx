import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { Conn } from '@/lib/api'
import {
  activeConn,
  rowLimits,
  setEditorFontSize,
  setLimit,
  setQueryTimeout,
  setZoom,
  useApp,
  zoomLevels,
} from '@/lib/state'
import { setTheme, type Theme, useTheme } from '@/lib/theme'

const control = 'min-w-0 rounded-lg border bg-background px-2 py-1.5 text-sm'

export function Settings({
  onClose,
  onEditConnection,
}: {
  onClose: () => void
  onEditConnection: (conn: Conn) => void
}) {
  const theme = useTheme()
  const [connId, setConnId] = useState(() => activeConn()?.id ?? useApp.getState().conns[0]?.id ?? '')
  const connections = useApp((s) => s.conns)
  const limit = useApp((s) => s.limit)
  const zoom = useApp((s) => s.zoom)
  const fontSize = useApp((s) => s.editorFontSize)
  const timeout = useApp((s) => s.queryTimeouts[connId] ?? 0)
  const conn = connections.find((c) => c.id === connId)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(var(--workspace-height)*0.85)] overflow-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Preferences saved on this device.</DialogDescription>
        </DialogHeader>
        <section className="grid gap-3 text-sm">
          <label className="flex items-center justify-between gap-3">
            <span>Theme</span>
            <select className={control} value={theme} onChange={(event) => setTheme(event.target.value as Theme)}>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span>Editor font size</span>
            <select
              className={control}
              value={fontSize}
              onChange={(event) => setEditorFontSize(Number(event.target.value))}
            >
              {[11, 12, 13, 14, 16, 18, 20].map((size) => (
                <option key={size} value={size}>
                  {size} px
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span>App zoom</span>
            <select className={control} value={zoom} onChange={(event) => setZoom(Number(event.target.value))}>
              {zoomLevels.map((level) => (
                <option key={level} value={level}>
                  {level}%
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span>Default row limit</span>
            <select className={control} value={limit} onChange={(event) => setLimit(Number(event.target.value))}>
              {rowLimits.map((count) => (
                <option key={count} value={count}>
                  {count.toLocaleString()}
                </option>
              ))}
            </select>
          </label>
        </section>
        {connections.length > 0 && (
          <section className="grid gap-3 border-t pt-4 text-sm">
            <label className="grid gap-1">
              <span>Connection</span>
              <select className={control} value={connId} onChange={(event) => setConnId(event.target.value)}>
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {conn && (
              <>
                <label className="flex items-center justify-between gap-3">
                  <span>Request timeout</span>
                  <select
                    className={control}
                    value={timeout}
                    onChange={(event) => setQueryTimeout(conn.id, Number(event.target.value))}
                  >
                    <option value={0}>Off</option>
                    {[5, 15, 30, 60, 120, 300].map((seconds) => (
                      <option key={seconds} value={seconds}>
                        {seconds} seconds
                      </option>
                    ))}
                  </select>
                </label>
                <p className="text-xs text-muted-foreground">
                  Pichy DB stops waiting and requests cancellation. Database work may continue if the driver cannot
                  cancel it.
                </p>
                <div className="flex items-center justify-between">
                  <span>{conn.readOnly ? 'Read-only' : 'Read and write'}</span>
                  <Button variant="outline" size="sm" onClick={() => onEditConnection(conn)}>
                    Edit connection
                  </Button>
                </div>
              </>
            )}
          </section>
        )}
      </DialogContent>
    </Dialog>
  )
}
