import type { Kind } from './types.ts'

const dialects: Partial<Record<Kind, string>> = {
  postgres: 'PostgreSQL',
  mysql: 'MySQL',
  sqlite: 'SQLite',
  d1: 'SQLite',
  sqlserver: 'TransactSQL',
}

// The parser exposes different identifier and CTE shapes across dialects.
// Read only the nodes we use and treat unsupported shapes as unnamed.
type Node = {
  type?: string
  value?: string | number | boolean
  name?: string | Node
  expr?: Node

  as?: string
  column?: string | Node
  table?: string
  operator?: string
  left?: Node
  right?: Node
  args?: Node
  over?: { as_window_specification?: { window_specification?: { partitionby?: Node[]; orderby?: Node[] } } }
}
type Statement = {
  type: string
  ast?: Statement
  table?: Node[]
  from?: { table?: string; expr?: { ast?: Statement } }[]
  with?: { name: Node; stmt: Statement }[]
  columns?: Node[]
  groupby?: { columns?: Node[] }
  where?: Node
  set?: (Omit<Node, 'value'> & { value?: Node })[]
  orderby?: Node[]
  limit?: { value: Node[] }
  top?: Node
  _next?: Statement
}

function name(id?: Node | string): string {
  if (typeof id === 'string') return id
  if (typeof id?.value === 'string') return id.value
  return id?.expr ? name(id.expr) : ''
}
const words = (s: string) => s.replace(/_/g, ' ').trim()
const column = (n?: Node) => name(n?.column)
const clean = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 96)
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function metric(expr: Node | undefined, columns: Node[]) {
  if (!expr) return ''
  if (expr.type === 'column_ref') return words(column(expr))
  if (expr.type !== 'aggr_func') return ''
  const field = column(expr.args?.expr)
  const alias = columns.find((c) => c.as && c.expr?.name === expr.name && column(c.expr?.args?.expr) === field)?.as
  return words(alias || [name(expr.name).toLowerCase(), field].filter(Boolean).join(' '))
}

function summarize(stmt: Statement, depth = 0): string {
  if (depth > 6) return ''
  const source = stmt.from?.[0]
  const table = words(source?.table || stmt.table?.[0]?.table || '')
  const where = stmt.where
  const inner = source?.expr?.ast ?? (source?.table && stmt.with?.find((w) => name(w.name) === source.table)?.stmt)
  if (inner && stmt.type === 'select') {
    const sub = inner.ast ?? inner
    const cols = Array.isArray(sub.columns) ? sub.columns : []
    const ranking = cols.find(
      (c) =>
        c.as &&
        c.as === column(where?.left) &&
        ['ROW_NUMBER', 'RANK', 'DENSE_RANK'].includes(name(c.expr?.name).toUpperCase()),
    )
    const window = ranking?.expr?.over?.as_window_specification?.window_specification
    const order = window?.orderby?.[0]
    const count = where?.right?.value
    if (order && where?.operator === '<=' && typeof count === 'number' && sub.from?.[0]?.table) {
      const by = metric(order.expr, cols)
      const per = words(column(window?.partitionby?.[0]?.expr))
      return `${order.type === 'DESC' ? 'Top' : 'First'} ${count} ${words(sub.from[0].table)}${by ? ` by ${by}` : ''}${per ? ` per ${per}` : ''}`
    }
    if (!stmt.groupby && !stmt.where && !stmt.orderby && !stmt.columns?.some((c) => c.expr?.type === 'aggr_func'))
      return summarize(sub, depth + 1)
  }
  if (!table) return ''
  const field = column(where?.left)
  const value = where?.right?.value
  if (stmt.type === 'update') {
    const change = stmt.set?.[0]
    if (stmt.set?.length === 1 && name(change?.column) === 'active' && typeof change?.value === 'object') {
      const flag = change.value.value
      if (typeof flag === 'boolean') return `${flag ? 'Activate' : 'Deactivate'} ${table}`
    }
    return `Update ${table}`
  }
  if (stmt.type === 'delete')
    return `Delete ${where?.operator === '=' && value === true && field ? `${words(field)} ` : ''}${table}`
  if (stmt.type === 'insert' || stmt.type === 'replace') return `${capitalize(stmt.type)} into ${table}`
  if (stmt.type !== 'select') return ''
  if (stmt._next) return `Combine ${table} and ${words(stmt._next.from?.[0]?.table || 'other results')}`
  const cols = Array.isArray(stmt.columns) ? stmt.columns : []
  const group = stmt.groupby?.columns
    ?.map((c) => words(column(c)))
    .filter(Boolean)
    .slice(0, 2)
    .join(' and ')
  const agg = cols.find((c) => c.expr?.type === 'aggr_func')
  const measure = agg && (agg.as ? words(agg.as) : metric(agg.expr, cols))
  if (group) return `${capitalize(measure && measure !== 'count' ? measure : table)} by ${group}`
  const limit = stmt.top?.value ?? stmt.limit?.value?.at(-1)?.value
  const order = stmt.orderby?.[0]
  const by = metric(order?.expr, cols)
  if (typeof limit === 'number' && order && by)
    return `${order.type === 'DESC' ? 'Top' : 'First'} ${limit} ${table} by ${by}`
  if (measure) return `${capitalize(measure)} for ${table}`
  if (where?.operator === '=' && field === 'status' && typeof value === 'string' && /^[a-z_]{1,24}$/i.test(value))
    return `${capitalize(words(value))} ${table}`
  if (field) return `${capitalize(table)} by ${words(field)}`
  if (stmt.from?.[1]?.table) return `${capitalize(table)} with ${words(stmt.from[1].table)}`
  return `Browse ${table}`
}

export async function suggestTitle(kind: Kind, query: string): Promise<string> {
  const sql = query.trim()
  const comment = sql.match(/^(?:--|\/\/|#)[ \t]*([^\r\n]+)/)?.[1] ?? sql.match(/^\/\*(?![+!])([\s\S]*?)\*\//)?.[1]
  if (comment && clean(comment)) return clean(comment)
  const database = dialects[kind]
  if (!database) return clean(sql.split('\n', 1)[0] || 'New query')
  // Naming never needs to parse a bulk import or interrupt a successful run.
  if (sql.length <= 32768) {
    try {
      const { default: parser } = await import('node-sql-parser')
      const ast = new parser.Parser().astify(sql, { database })
      const statements = (Array.isArray(ast) ? ast : [ast]) as unknown as Statement[]
      const title = statements[0] ? summarize(statements[0]) : ''
      if (title) return clean(title + (statements.length > 1 ? ` (+${statements.length - 1} more)` : ''))
    } catch {
      // Unsupported vendor syntax still gets a short label.
    }
  }
  return clean(sql.split('\n', 1)[0]?.replace(/'(?:''|[^'])*'/g, "'…'") || 'New query')
}
