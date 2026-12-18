import { describe, expect, it } from 'vitest'
import type { MailBudget } from '../../ports/mailBudget'

/**
 * The shared `MailBudget` contract, run against the fake and the SQLite adapter. Each subject is built with
 * the ceiling the test asks for (`null` for none).
 */
export const mailBudgetContract = (
  name: string,
  makeSubject: (
    maxPerDay: number | null,
    guestMaxPerDay?: number | null,
  ) => Promise<{
    budget: MailBudget
    dispose?: () => Promise<void>
  }>,
): void => {
  describe(`MailBudget contract: ${name}`, () => {
    const withBudget = async (
      maxPerDay: number | null,
      body: (budget: MailBudget) => Promise<void>,
      guestMaxPerDay: number | null = null,
    ): Promise<void> => {
      const { budget, dispose } = await makeSubject(maxPerDay, guestMaxPerDay)
      try {
        await body(budget)
      } finally {
        await dispose?.()
      }
    }

    const DAY = '2026-12-13'
    const NEXT = '2026-12-14'

    it('has counted nothing on a day nobody sent on', () =>
      withBudget(10, async (budget) => {
        expect(await budget.used(DAY)).toBe(0)
      }))

    it('takes mails that fit under the ceiling and counts them', () =>
      withBudget(10, async (budget) => {
        expect(await budget.take(DAY, 4)).toBe(true)
        expect(await budget.take(DAY, 6)).toBe(true)
        expect(await budget.used(DAY)).toBe(10)
      }))

    it('takes all of them or none: a request that does not fit moves nothing', () =>
      withBudget(10, async (budget) => {
        await budget.take(DAY, 8)

        expect(await budget.take(DAY, 3)).toBe(false)
        expect(await budget.used(DAY)).toBe(8)
        expect(await budget.take(DAY, 2)).toBe(true)
      }))

    it('refuses a first request larger than the ceiling and records nothing', () =>
      withBudget(5, async (budget) => {
        expect(await budget.take(DAY, 6)).toBe(false)
        expect(await budget.used(DAY)).toBe(0)
      }))

    it('gives the last places to one of two callers who race for them', () =>
      withBudget(3, async (budget) => {
        const results = await Promise.all([budget.take(DAY, 2), budget.take(DAY, 2)])

        expect(results.filter(Boolean)).toHaveLength(1)
        expect(await budget.used(DAY)).toBe(2)
      }))

    it('counts per day', () =>
      withBudget(2, async (budget) => {
        await budget.take(DAY, 2)

        expect(await budget.take(NEXT, 2)).toBe(true)
        expect(await budget.used(DAY)).toBe(2)
        expect(await budget.used(NEXT)).toBe(2)
      }))

    it.each([0, -1])('refuses to take %i mails and writes nothing', (n) =>
      withBudget(10, async (budget) => {
        expect(await budget.take(DAY, n)).toBe(false)
        expect(await budget.used(DAY)).toBe(0)
      }),
    )

    it.each([0, -1])('refuses to take %i mails with no ceiling either', (n) =>
      withBudget(null, async (budget) => {
        expect(await budget.take(DAY, n)).toBe(false)
        expect(await budget.used(DAY)).toBe(0)
      }),
    )

    it('takes anything when there is no ceiling, and still counts', () =>
      withBudget(null, async (budget) => {
        expect(await budget.take(DAY, 100_000)).toBe(true)
        expect(await budget.used(DAY)).toBe(100_000)
      }))

    it('counts a mail that cannot be refused with no condition, past the ceiling, and then refuses the families', () =>
      withBudget(5, async (budget) => {
        await budget.count(DAY, 4)
        await budget.count(DAY, 4)

        expect(await budget.used(DAY)).toBe(8)
        expect(await budget.take(DAY, 1)).toBe(false)
      }))

    it('erases the days before the one given, and only those', () =>
      withBudget(null, async (budget) => {
        await budget.count('2026-12-01', 1)
        await budget.count('2026-12-06', 2)
        await budget.count('2026-12-07', 3)

        expect(await budget.deleteBefore('2026-12-07')).toBe(2)
        expect(await budget.used('2026-12-01')).toBe(0)
        expect(await budget.used('2026-12-06')).toBe(0)
        expect(await budget.used('2026-12-07')).toBe(3)
        expect(await budget.deleteBefore('2026-12-07')).toBe(0)
      }))

    describe("the guests' ceiling (spec 45)", () => {
      it("holds a mail to a guest under the guests' own ceiling, lower than the day's", () =>
        withBudget(
          10,
          async (budget) => {
            expect(await budget.take(DAY, 2, { guest: true })).toBe(true)
            expect(await budget.take(DAY, 1, { guest: true })).toBe(false)
            expect(await budget.usedByGuests(DAY)).toBe(2)
            expect(await budget.used(DAY)).toBe(2)
          },
          2,
        ))

      it("leaves the hosts' mails their place when the guests' ceiling is reached", () =>
        withBudget(
          10,
          async (budget) => {
            await budget.take(DAY, 2, { guest: true })

            expect(await budget.take(DAY, 8)).toBe(true)
            expect(await budget.used(DAY)).toBe(10)
            expect(await budget.usedByGuests(DAY)).toBe(2)
          },
          2,
        ))

      it("refuses a mail to a guest when the day is full though the guests' ceiling is not, and moves nothing", () =>
        withBudget(
          4,
          async (budget) => {
            await budget.take(DAY, 3)

            expect(await budget.take(DAY, 2, { guest: true })).toBe(false)
            expect(await budget.usedByGuests(DAY)).toBe(0)
            expect(await budget.used(DAY)).toBe(3)
          },
          3,
        ))

      it('counts what is not for a guest in the day only', () =>
        withBudget(
          10,
          async (budget) => {
            await budget.take(DAY, 3)
            await budget.take(DAY, 1, { guest: false })
            await budget.count(DAY, 2)

            expect(await budget.usedByGuests(DAY)).toBe(0)
            expect(await budget.used(DAY)).toBe(6)
          },
          1,
        ))

      it("is not held by the guests' ceiling for a mail that is not for a guest", () =>
        withBudget(
          10,
          async (budget) => {
            expect(await budget.take(DAY, 5)).toBe(true)
          },
          1,
        ))

      it("takes all of them or none, and refuses a first request larger than the guests' ceiling", () =>
        withBudget(
          10,
          async (budget) => {
            expect(await budget.take(DAY, 4, { guest: true })).toBe(false)
            expect(await budget.usedByGuests(DAY)).toBe(0)
            expect(await budget.used(DAY)).toBe(0)
            expect(await budget.take(DAY, 2, { guest: true })).toBe(true)
            expect(await budget.take(DAY, 2, { guest: true })).toBe(false)
            expect(await budget.usedByGuests(DAY)).toBe(2)
          },
          3,
        ))

      it('gives the last guest place to one of two callers who race for it', () =>
        withBudget(
          10,
          async (budget) => {
            const results = await Promise.all([
              budget.take(DAY, 1, { guest: true }),
              budget.take(DAY, 1, { guest: true }),
            ])

            expect(results.filter(Boolean)).toHaveLength(1)
          },
          1,
        ))

      it("has no guests' ceiling when none is set, and counts them all the same", () =>
        withBudget(null, async (budget) => {
          expect(await budget.take(DAY, 50, { guest: true })).toBe(true)
          expect(await budget.usedByGuests(DAY)).toBe(50)
        }))

      it("counts per day, and erases the guests' count with its day", () =>
        withBudget(
          null,
          async (budget) => {
            await budget.take('2026-12-01', 1, { guest: true })
            await budget.take(DAY, 1, { guest: true })

            expect(await budget.take(NEXT, 1, { guest: true })).toBe(true)
            await budget.deleteBefore(DAY)

            expect(await budget.usedByGuests('2026-12-01')).toBe(0)
            expect(await budget.usedByGuests(DAY)).toBe(1)
          },
          1,
        ))

      it('refuses to take no mail for a guest', () =>
        withBudget(null, async (budget) => {
          expect(await budget.take(DAY, 0, { guest: true })).toBe(false)
        }))
    })
  })
}
