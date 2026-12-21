import { useId, useState } from 'react'
import { Badge } from '../../../design-system/components/Badge'
import { Button } from '../../../design-system/components/Button'
import { ChoiceChips } from '../../../design-system/components/ChoiceChips'
import { useToast } from '../../../design-system/components/useToast'
import { LOCALE_NAMES, type Locale } from '../../../lib/i18n/locale'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import {
  MISSION_OCCASIONS,
  isIdeaPresent,
  missionIdeas,
  type MissionOccasion,
} from './missionIdeas'
import { useMissionIdeaWrites } from './useMissionIdeaWrites'
import styles from './MissionIdeasBlock.module.css'

/** Not an idea's text, so the batch and a single add never share a busy key. */
const STARTER_KEY = 'starter-batch'

/** How many ideas "Add these" creates, from the top of the occasion's list. */
export const STARTER_COUNT = 6

export interface MissionIdeasBlockProps {
  readonly slug: string
  /** The language of the evening: what the ideas are written in, since they become the host's own. */
  readonly locale: Locale
  readonly occasion: MissionOccasion
  readonly onOccasion: (occasion: MissionOccasion) => void
  /** The last refusal, kept by the panel: the block changes place when the first mission arrives. */
  readonly failure: string | null
  readonly onFailure: (message: string | null) => void
  /** The prompts the host already has, as the server holds them. */
  readonly prompts: readonly string[]
  /** The list has reached its ceiling: nothing more can be added. */
  readonly full: boolean
  /** Say why the buttons are off. The form says it too while it is the one showing, so not twice. */
  readonly explainFull: boolean
  /** The list has been read and holds nothing: offer the starter set. */
  readonly empty: boolean
  readonly max: number
  readonly onChanged: () => void
}

const isOccasion = (value: string): value is MissionOccasion =>
  MISSION_OCCASIONS.some((occasion) => occasion === value)

/**
 * "Need ideas?": ready-made prompts per occasion, one click from becoming a mission (spec 50).
 *
 * Adding one is the form's own `POST`; after that it is the host's mission, edited or deleted like
 * any other, with no link back here. Written in the evening's language, not the console's: a
 * mission is shown as typed, on the wall and on the phones.
 *
 * The rows are plain blocks and not a `<ul>`: the mission list above is the page's one list of
 * missions, and a second one made every `listitem` query read the ideas as missions too.
 */
export function MissionIdeasBlock({
  slug,
  locale,
  occasion,
  onOccasion,
  failure,
  onFailure,
  prompts,
  full,
  explainFull,
  empty,
  max,
  onChanged,
}: MissionIdeasBlockProps) {
  const t = useTranslations()
  const toast = useToast()
  const writes = useMissionIdeaWrites()
  const headingId = useId()
  /** The idea being added, `starter` for the batch, `null` at rest. One write at a time. */
  const [working, setWorking] = useState<string | null>(null)

  const copy = t.admin.missionIdeas
  const ideas = missionIdeas(locale, occasion)

  const addOne = async (text: string) => {
    const idea = ideas.find((candidate) => candidate.text === text)
    if (idea === undefined) return
    onFailure(null)
    setWorking(text)
    const outcome = await writes.create(slug, idea)
    setWorking(null)
    if (outcome.created) {
      toast.show(t.admin.missionAdded, { tone: 'success' })
      onChanged()
      return
    }
    // A duplicate or a ceiling means the list on screen is stale: read it again.
    if (outcome.code === 'mission.duplicate' || outcome.code === 'mission.limitReached') {
      onChanged()
    }
    onFailure(outcome.message)
  }

  const addStarter = async () => {
    const batch = ideas.slice(0, STARTER_COUNT)
    onFailure(null)
    setWorking(STARTER_KEY)
    let added = 0
    let stopped: string | null = null
    for (const idea of batch) {
      // In series: the ceiling and the duplicate check are the server's, one write at a time.
      const outcome = await writes.create(slug, idea)
      if (outcome.created) {
        added += 1
      } else if (outcome.code !== 'mission.duplicate') {
        // A concurrent add of the same idea is skipped; any other refusal, the ceiling included,
        // means the rest would be refused too.
        stopped = outcome.message
        break
      }
    }
    setWorking(null)
    onChanged()
    if (added > 0) {
      toast.show(
        added === batch.length ? copy.ideasAdded(added) : copy.ideasAddedOf(added, batch.length),
        { tone: 'success' },
      )
    }
    if (stopped !== null) onFailure(stopped)
    // Every idea was already there (a second moderator, a stale list): say so rather than nothing.
    else if (added === 0) onFailure(t.errors['mission.duplicate'])
  }

  const busy = working !== null

  return (
    <section className={styles['ideas']} aria-labelledby={headingId}>
      <h3 id={headingId} className={styles['title']}>
        {copy.title}
      </h3>
      <ChoiceChips
        legend={copy.occasionLegend}
        value={occasion}
        options={MISSION_OCCASIONS.map((value) => ({ value, label: copy.occasions[value] }))}
        onChange={(value) => {
          if (isOccasion(value)) onOccasion(value)
        }}
      />
      <p className={styles['language']}>{copy.language(LOCALE_NAMES[locale])}</p>
      {empty ? (
        <div>
          <Button
            variant="primary"
            loading={working === STARTER_KEY}
            disabled={busy}
            onClick={() => void addStarter()}
          >
            {copy.addSix}
          </Button>
        </div>
      ) : null}
      <div className={styles['rows']}>
        {ideas.map((idea) => {
          const present = isIdeaPresent(idea, prompts)
          return (
            <div key={idea.text} className={styles['row']}>
              <span className={styles['idea']}>
                <span className={styles['text']}>{idea.text}</span>
                {idea.scope === 'event' ? <Badge tone="accent">{copy.evening}</Badge> : null}
              </span>
              {present ? (
                <span className={styles['added']}>{copy.added}</span>
              ) : (
                <Button
                  size="sm"
                  className={styles['add']}
                  aria-label={copy.addIdea(idea.text)}
                  loading={working === idea.text}
                  disabled={full || busy}
                  onClick={() => void addOne(idea.text)}
                >
                  {copy.add}
                </Button>
              )}
            </div>
          )
        })}
      </div>
      {failure === null ? null : (
        <p role="alert" className={styles['failure']}>
          {failure}
        </p>
      )}
      {full && explainFull ? <p className={styles['full']}>{t.admin.missionsFull(max)}</p> : null}
    </section>
  )
}
