import { describe, expect, it } from 'vitest'
import { mailBudgetContract } from '../../application/testing/contracts/mailBudgetContract'
import { closeDatabase, type Db } from './connection'
import { SqliteMailBudget } from './sqliteMailBudget'
import { migratedDb as copyMigratedDb } from './testing/migratedDatabase'

const migratedDatabase = (): Db => {
  const db = copyMigratedDb()
  return db
}

mailBudgetContract('sqlite', async (maxPerDay, guestMaxPerDay) => {
  const db = migratedDatabase()
  return {
    budget: new SqliteMailBudget(db, maxPerDay, guestMaxPerDay ?? null),
    dispose: async () => {
      closeDatabase(db)
    },
  }
})

describe('SqliteMailBudget', () => {
  it('keeps one row per day', async () => {
    const db = migratedDatabase()
    const budget = new SqliteMailBudget(db, 10)

    await budget.take('2026-12-13', 2)
    await budget.take('2026-12-13', 3)
    await budget.count('2026-12-13', 1)

    expect(db.prepare(`SELECT day, count, guest_count FROM mail_daily_counts`).all()).toEqual([
      { day: '2026-12-13', count: 6, guest_count: 0 },
    ])
    closeDatabase(db)
  })
})
