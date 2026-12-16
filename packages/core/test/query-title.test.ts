import { describe, expect, it } from 'vitest'
import { suggestTitle } from '../src/query-title.ts'

describe('query titles', () => {
  it.each([
    ['postgres', 'SELECT * FROM users', 'Browse users'],
    ['postgres', "SELECT * FROM orders WHERE status = 'pending'", 'Pending orders'],
    ['postgres', 'UPDATE users SET active = false', 'Deactivate users'],
    ['mysql', 'DELETE FROM sessions WHERE expired = true', 'Delete expired sessions'],
    ['sqlite', 'SELECT city, COUNT(*) FROM orders GROUP BY city', 'Orders by city'],
    ['d1', 'SELECT * FROM order_items; SELECT * FROM users', 'Browse order items (+1 more)'],
    ['sqlserver', 'SELECT TOP 5 * FROM [dbo].[users] ORDER BY created_at DESC', 'Top 5 users by created at'],
    ['mysql', 'WITH recent AS (SELECT * FROM orders) SELECT * FROM recent', 'Browse orders'],
    ['postgres', 'select * from (select * from orders) o', 'Browse orders'],
    ['postgres', 'SELECT * FROM users u JOIN orders o ON o.user_id=u.id', 'Users with orders'],
    ['postgres', '-- Monthly report\nselect * from users', 'Monthly report'],
    ['mysql', '/* Monthly\n   revenue */ SELECT 1', 'Monthly revenue'],
    ['mongo', '// New customers\ndb.users.find({})', 'New customers'],
    ['postgres', "INVALID SQL 'secret'", "INVALID SQL '…'"],
  ] as const)('names %s %s', async (kind, sql, expected) => {
    expect(await suggestTitle(kind, sql)).toBe(expected)
  })

  it('resolves the ranking, metric and partition inside a CTE', async () => {
    const sql = `WITH ranked AS (
      SELECT u.id, u.name, SUM(o.total) AS revenue,
        ROW_NUMBER() OVER (PARTITION BY u.region ORDER BY SUM(o.total) DESC) AS rank
      FROM users u JOIN orders o ON u.id = o.user_id
      WHERE o.created_at >= NOW() - INTERVAL '30 days'
      GROUP BY u.id, u.name, u.region
    ) SELECT * FROM ranked WHERE rank <= 10;`
    expect(await suggestTitle('postgres', sql)).toBe('Top 10 users by revenue per region')
  })
})
