import { useCallback } from 'react'
import { cx } from '../../../design-system/classNames'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { Notice } from '../../../design-system/components/Notice'
import type { BookEdit } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import styles from './BookTexts.module.css'

export interface BookGuestbookPanelProps {
  readonly slug: string
  /** The book's own setting (Réglages): without it no word is printed. */
  readonly included: boolean
  readonly excluded: readonly string[]
  readonly quote: string | null
  readonly busy: boolean
  readonly onApply: (edit: BookEdit) => void
}

/**
 * « Livre d'or » (spec 47, §4.4): the published words of the guests, printed as they were written. The host chooses
 * which come in and which one becomes the large quotation; the words themselves are never edited here.
 */
export function BookGuestbookPanel(props: BookGuestbookPanelProps) {
  const t = useTranslations()
  const e = t.bookEditor
  // Off in the settings, nothing is read: the words would not be printed.
  return props.included ? (
    <GuestbookWords {...props} />
  ) : (
    <p className={styles['hint']}>{e.txGuestbookOff}</p>
  )
}

function GuestbookWords(props: BookGuestbookPanelProps) {
  const { slug, excluded, quote, busy } = props
  const t = useTranslations()
  const e = t.bookEditor
  const api = useApi()
  const load = useCallback(
    (signal: AbortSignal) => api.guestbookQueue(slug, signal, { status: 'published' }),
    [api, slug],
  )
  const state = useLoader(load)

  if (state.error !== null) return <LoadFailure message={state.error} onRetry={state.reload} />
  if (state.data === null) return <Pending label={e.txGuestbookLoading} />
  // A recording has no words to print: only written messages are listed.
  const words = state.data.items.filter((item) => item.voice === null && item.text !== null)
  if (words.length === 0) return <p className={styles['hint']}>{e.txGuestbookEmpty}</p>
  const off = new Set(excluded)
  const inBook = words.filter((item) => !off.has(item.id)).length

  return (
    <>
      <Notice tone="neutral" variant="boxed">
        {e.txGuestbookNote}
      </Notice>
      <p className={styles['meta']}>{e.txGuestbookCount(inBook, words.length)}</p>
      <ul className={styles['words']}>
        {words.map((item) => {
          const name = item.authorName ?? e.txGuestbookAnonymous
          const on = !off.has(item.id)
          const quoted = quote === item.id
          return (
            <li key={item.id} className={styles['word']}>
              <div className={styles['wordHead']}>
                <label className={styles['wordName']}>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={busy}
                    aria-label={e.txGuestbookInclude(name)}
                    onChange={() =>
                      props.onApply({ op: 'setGuestbook', messageId: item.id, included: !on })
                    }
                  />
                  <span>{name}</span>
                </label>
                <button
                  type="button"
                  className={cx(styles['quote'], quoted && styles['quoted'])}
                  aria-pressed={quoted}
                  disabled={busy || !on}
                  onClick={() =>
                    props.onApply({ op: 'setQuote', messageId: quoted ? null : item.id })
                  }
                >
                  {e.txGuestbookQuote}
                </button>
              </div>
              <p className={styles['wordText']}>{item.text}</p>
            </li>
          )
        })}
      </ul>
      <p className={styles['hint']}>{e.txGuestbookVoice}</p>
    </>
  )
}
