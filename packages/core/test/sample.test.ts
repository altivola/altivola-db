import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { openSQLite, sqlitePath, sqliteURL } from '../src/drivers/sqlite.ts'
import { createSampleDatabase, sampleQuery } from '../src/sample.ts'

const tempDir = () => mkdtempSync(join(tmpdir(), 'altivola-db-sample-'))

async function rows(url: string, q: string) {
  const driver = await openSQLite(url, false)
  try {
    const [result] = await driver.query('', q, 1000)
    if (!result || result.error) throw new Error(result?.error ?? 'no result')
    return result.rows
  } finally {
    await driver.close()
  }
}

it('makes a library to look at, with a tree, an index and a view', async () => {
  const dir = tempDir()
  const path = createSampleDatabase(dir)
  expect(path).toBe(join(dir, 'samples', 'library.db'))
  const url = sqliteURL(path)

  expect(await rows(url, 'select count(*) from authors')).toEqual([['10']])
  expect(await rows(url, 'select count(*) from books')).toEqual([['24']])
  expect(await rows(url, 'select count(*) from members')).toEqual([['10']])
  expect(await rows(url, 'select count(*) from loans')).toEqual([['40']])
  // One loan in four is still out, and the oldest of them is long overdue.
  expect(await rows(url, 'select count(*) from loans where returned_on is null')).toEqual([['10']])
  expect(Number((await rows(url, 'select count(*) from overdue_loans'))[0]?.[0])).toBeGreaterThan(0)

  const driver = await openSQLite(url, false)
  try {
    const tree = await driver.tree()
    const names = JSON.stringify(tree)
    for (const name of ['authors', 'books', 'members', 'loans', 'overdue_loans']) expect(names).toContain(name)
  } finally {
    await driver.close()
  }
})

it('starts with a query that works and joins the books to their authors', async () => {
  const url = sqliteURL(createSampleDatabase(tempDir()))
  const result = await rows(url, sampleQuery)
  expect(result).toHaveLength(24)
  expect(result[0]).toEqual(['Things Fall Apart', 'Chinua Achebe', '1958', 'Novel'])
})

it('leaves an existing file alone, so changes stay', async () => {
  const dir = tempDir()
  const url = sqliteURL(createSampleDatabase(dir))
  const driver = await openSQLite(url, false)
  await driver.query('', "insert into authors (name, country) values ('Me', 'Indonesia')", 10)
  await driver.close()

  expect(createSampleDatabase(dir)).toBe(join(dir, 'samples', 'library.db'))
  expect(await rows(url, 'select count(*) from authors')).toEqual([['11']])
})

it('builds a connection URL that gives the same path back, whatever is in it', () => {
  for (const path of [
    '/Users/me/Library/Application Support/altivola-db/samples/library.db',
    '/home/ann/100% done?/library.db',
    'C:\\Users\\Ann\\AppData\\Roaming\\altivola-db\\samples\\library.db',
  ]) {
    expect(sqlitePath(sqliteURL(path))).toEqual({ path, query: '' })
  }
})
