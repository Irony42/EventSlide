import type { UiText } from '../../../lib/i18n/translations'
import type { BookSettingGroupId } from './BookSettings'

/** The tabs at the foot of the phone's screen (spec 53, P17). Printing is in the « … » menu. */
export const phoneTabs = (
  t: UiText,
  texts: boolean,
): readonly { readonly id: BookSettingGroupId; readonly label: string }[] => [
  { id: 'style', label: t.admin.bookStyleLegend },
  { id: 'cover', label: t.bookPage.coverLegend },
  { id: 'content', label: t.admin.bookOptionsLegend },
  ...(texts ? [{ id: 'texts' as const, label: t.bookPage.groupTexts }] : []),
]
