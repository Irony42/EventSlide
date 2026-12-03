import type { ReactNode } from 'react'
import { EmptyState } from '../../../design-system/components/EmptyState'
import { Ornament } from '../../../design-system/components/Ornament'
import { Seal } from '../../../design-system/components/Seal'
import styles from './RsvpsEmpty.module.css'

export interface RsvpsEmptyProps {
  readonly title: string
  readonly description: string
  readonly action?: ReactNode
}

/**
 * The replies' and the households' empty state: a card with its own opaque ground, a waiting seal
 * and the ornament under the title. The pages sit over the ambiance's photograph, and a dashed
 * outline with grey text on it was not readable (carton audit, 03/12).
 *
 * Surface: the host's laptop and phone.
 */
export function RsvpsEmpty({ title, description, action }: RsvpsEmptyProps) {
  return (
    <EmptyState
      className={styles['empty']}
      icon={<Seal name={title} state="pending" />}
      title={title}
      description={description}
      {...(action === undefined ? {} : { action })}
    >
      <Ornament />
    </EmptyState>
  )
}
