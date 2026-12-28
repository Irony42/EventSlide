import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Page, Response } from '@playwright/test'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { goPastTheStall, STALL_MS } from '../tests/e2e/fixtures/webkitStall'

/** What a navigation of the fake page does: nothing at all, answers and never ends, ends, or fails. */
type Step = 'silent' | 'slow' | 'arrives' | Error

const aPage = (steps: readonly Step[], startsAt = 'about:blank') => {
  const frame = {}
  const listeners = new Set<(response: Response) => void>()
  const asked: string[] = []
  let at = startsAt
  const page = {
    url: () => at,
    mainFrame: () => frame,
    on: (_name: string, listener: (response: Response) => void) => listeners.add(listener),
    off: (_name: string, listener: (response: Response) => void) => listeners.delete(listener),
    goto: (url: string) => {
      const step = steps[asked.length]
      asked.push(url)
      if (step === 'silent') return new Promise(() => undefined)
      if (step instanceof Error) return Promise.reject(step)
      const response = {
        request: () => ({ isNavigationRequest: () => true, frame: () => frame }),
      } as unknown as Response
      for (const listener of listeners) listener(response)
      if (step === 'slow') return new Promise(() => undefined)
      at = url
      return Promise.resolve(response)
    },
  }
  return { page: page as unknown as Page, asked, listeners }
}

const settled = async (navigation: Promise<unknown>): Promise<string> => {
  let state = 'waiting'
  navigation.then(
    () => (state = 'arrived'),
    (error: Error) => (state = error.message),
  )
  await vi.advanceTimersByTimeAsync(STALL_MS * 3)
  return state
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('goPastTheStall', () => {
  it('asks a first navigation again, once, when it had no answer at all', async () => {
    const { page, asked, listeners } = aPage(['silent', 'arrives'])
    const excuse = vi.fn(() => true)
    goPastTheStall(page, { excuse })

    expect(await settled(page.goto('/admin'))).toBe('arrived')
    expect(asked).toEqual(['/admin', '/admin'])
    expect(excuse).toHaveBeenCalledExactlyOnceWith('/admin')
    expect(listeners.size).toBe(0)
  })

  it.each<[string, readonly Step[], string]>([
    ['arrived', ['arrives'], 'arrived'],
    ['was answered and is slow', ['slow', 'arrives'], 'waiting'],
    ['failed', [new Error('net down'), 'arrives'], 'net down'],
  ])('asks nothing again when the first navigation %s', async (_name, steps, outcome) => {
    const { page, asked } = aPage(steps)
    const excuse = vi.fn(() => true)
    goPastTheStall(page, { excuse })

    expect(await settled(page.goto('/admin'))).toBe(outcome)
    expect(asked).toHaveLength(1)
    expect(excuse).not.toHaveBeenCalled()
  })

  it('leaves a second silence to the test, and a stall it may not excuse', async () => {
    const twice = aPage(['silent', 'silent', 'arrives'])
    goPastTheStall(twice.page, { excuse: () => true })
    const refused = aPage(['silent', 'arrives'])
    goPastTheStall(refused.page, { excuse: () => false })

    expect(await settled(twice.page.goto('/admin'))).toBe('waiting')
    expect(twice.asked).toHaveLength(2)
    expect(await settled(refused.page.goto('/admin'))).toBe('waiting')
    expect(refused.asked).toHaveLength(1)
  })

  it('watches the first navigation of a blank page only', async () => {
    const second = aPage(['arrives', 'silent', 'arrives'])
    goPastTheStall(second.page, { excuse: () => true })
    await second.page.goto('/login')
    const open = aPage(['silent', 'arrives'], '/e/salon')
    goPastTheStall(open.page, { excuse: () => true })

    expect(await settled(second.page.goto('/admin'))).toBe('waiting')
    expect(second.asked).toHaveLength(2)
    expect(await settled(open.page.goto('/admin'))).toBe('waiting')
    expect(open.asked).toHaveLength(1)
  })
})

describe('the end-to-end suite', () => {
  it('takes its `test` from the fixtures, never bare from Playwright', () => {
    const root = join(process.cwd(), 'tests/e2e')
    const bare = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && statSync(join(root, file)).isFile())
      .filter((file) =>
        /import \{[^}]*(?<!type )\btest\b[^}]*\} from '@playwright\/test'/.test(
          readFileSync(join(root, file), 'utf8'),
        ),
      )
      .map((file) => file.replaceAll('\\', '/'))

    expect(bare).toEqual(['fixtures/webkitStall.ts'])
  })
})
