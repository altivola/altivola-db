// A small SQLite database to try the app on: a library with authors, books, members and loans.
// The first run offers it, so there is something to look at before any real connection exists.

import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const schema = `
create table authors (
  id integer primary key,
  name text not null,
  country text not null
);
create table books (
  id integer primary key,
  title text not null,
  author_id integer not null references authors (id),
  year integer not null,
  genre text not null
);
create table members (
  id integer primary key,
  name text not null,
  city text not null,
  joined_on text not null
);
create table loans (
  id integer primary key,
  book_id integer not null references books (id),
  member_id integer not null references members (id),
  loaned_on text not null,
  due_on text not null,
  returned_on text
);
create index books_author_idx on books (author_id);
create index loans_book_idx on loans (book_id);
create index loans_member_idx on loans (member_id);
create view overdue_loans as
  select l.id, b.title, m.name as member, l.due_on
  from loans l
  join books b on b.id = l.book_id
  join members m on m.id = l.member_id
  where l.returned_on is null and l.due_on < date('now');
`

const authors: [string, string][] = [
  ['Pramoedya Ananta Toer', 'Indonesia'],
  ['Eka Kurniawan', 'Indonesia'],
  ['Dee Lestari', 'Indonesia'],
  ['Andrea Hirata', 'Indonesia'],
  ['Ursula K. Le Guin', 'United States'],
  ['Haruki Murakami', 'Japan'],
  ['Chinua Achebe', 'Nigeria'],
  ['Octavia E. Butler', 'United States'],
  ['Gabriel García Márquez', 'Colombia'],
  ['Toni Morrison', 'United States'],
]

// title, author (1 based, in the order above), year, genre
const books: [string, number, number, string][] = [
  ['Bumi Manusia', 1, 1980, 'Historical fiction'],
  ['Anak Semua Bangsa', 1, 1980, 'Historical fiction'],
  ['Jejak Langkah', 1, 1985, 'Historical fiction'],
  ['Rumah Kaca', 1, 1988, 'Historical fiction'],
  ['Cantik Itu Luka', 2, 2002, 'Novel'],
  ['Lelaki Harimau', 2, 2004, 'Novel'],
  ['O', 2, 2016, 'Novel'],
  ['Supernova: Ksatria, Puteri, dan Bintang Jatuh', 3, 2001, 'Science fiction'],
  ['Filosofi Kopi', 3, 2006, 'Short stories'],
  ['Perahu Kertas', 3, 2009, 'Romance'],
  ['Laskar Pelangi', 4, 2005, 'Novel'],
  ['Sang Pemimpi', 4, 2006, 'Novel'],
  ['A Wizard of Earthsea', 5, 1968, 'Fantasy'],
  ['The Left Hand of Darkness', 5, 1969, 'Science fiction'],
  ['The Dispossessed', 5, 1974, 'Science fiction'],
  ['Norwegian Wood', 6, 1987, 'Novel'],
  ['Kafka on the Shore', 6, 2002, 'Magical realism'],
  ['Things Fall Apart', 7, 1958, 'Novel'],
  ['Kindred', 8, 1979, 'Science fiction'],
  ['Dawn', 8, 1987, 'Science fiction'],
  ['Parable of the Sower', 8, 1993, 'Science fiction'],
  ['One Hundred Years of Solitude', 9, 1967, 'Magical realism'],
  ['Love in the Time of Cholera', 9, 1985, 'Romance'],
  ['Beloved', 10, 1987, 'Historical fiction'],
]

// The names are made up.
const members: [string, string, string][] = [
  ['Ayu Pratama', 'Jakarta', '2024-02-11'],
  ['Bima Santoso', 'Bandung', '2024-03-04'],
  ['Citra Wulandari', 'Yogyakarta', '2024-06-19'],
  ['Dimas Aryo', 'Surabaya', '2024-08-02'],
  ['Eka Putri', 'Bogor', '2024-10-27'],
  ['Fajar Nugroho', 'Semarang', '2025-01-15'],
  ['Gita Maharani', 'Denpasar', '2025-04-08'],
  ['Hendra Kusuma', 'Medan', '2025-07-23'],
  ['Indah Permata', 'Makassar', '2025-09-30'],
  ['Joko Wibowo', 'Malang', '2026-02-05'],
]

const day = (offset: number) => new Date(Date.UTC(2026, 8, 1 + offset)).toISOString().slice(0, 10)

/** 40 loans from September 2026, one in four not returned yet. The numbers are fixed, so every copy is the same. */
function loans(): [number, number, string, string, string | null][] {
  return Array.from({ length: 40 }, (_, i) => {
    const loaned = i * 2
    const returned = i % 4 === 0 ? null : day(loaned + 5 + ((i * 5) % 12))
    return [
      ((i * 7 + 3) % books.length) + 1,
      ((i * 3 + 1) % members.length) + 1,
      day(loaned),
      day(loaned + 14),
      returned,
    ]
  })
}

/**
 * Creates the sample database in `dir` unless it is there already, and returns its path. An existing file is left
 * alone, so changes a user made to it stay. The file is written aside and moved into place, so an interrupted
 * run never leaves half a database.
 */
export function createSampleDatabase(dir: string): string {
  const folder = join(dir, 'samples')
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const path = join(folder, 'library.db')
  if (existsSync(path)) return path
  const tmp = `${path}.${process.pid}.tmp`
  rmSync(tmp, { force: true })
  const db = new DatabaseSync(tmp)
  try {
    db.exec(schema)
    db.exec('begin')
    const authorStmt = db.prepare('insert into authors (name, country) values (?, ?)')
    for (const row of authors) authorStmt.run(...row)
    const bookStmt = db.prepare('insert into books (title, author_id, year, genre) values (?, ?, ?, ?)')
    for (const row of books) bookStmt.run(...row)
    const memberStmt = db.prepare('insert into members (name, city, joined_on) values (?, ?, ?)')
    for (const row of members) memberStmt.run(...row)
    const loanStmt = db.prepare(
      'insert into loans (book_id, member_id, loaned_on, due_on, returned_on) values (?, ?, ?, ?, ?)',
    )
    for (const row of loans()) loanStmt.run(...row)
    db.exec('commit')
  } catch (e) {
    db.close()
    rmSync(tmp, { force: true })
    throw e
  }
  db.close()
  renameSync(tmp, path)
  return path
}

/** A query to start with: every book with its author, oldest first. */
export const sampleQuery = `select b.title, a.name as author, b.year, b.genre
from books b
join authors a on a.id = b.author_id
order by b.year;`
