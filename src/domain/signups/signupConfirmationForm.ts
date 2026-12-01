/**
 * What the page behind a confirmation link shows (spec 37, ADR 0021): a form that also chooses the
 * password, or the button alone.
 *
 * - `password`: mode `open` **and** the disk guard satisfied right now. The person types a name and a
 *   password on the page that proves their mailbox, and the account opens in the same request.
 * - `button`: mode `review`, or `open` held back by the disk guard. Pressing the button confirms the
 *   address and the request waits for an operator, who sends the invitation by mail. The page does not
 *   say which of the two it is (a reason more to expose, and of no use to the visitor).
 *
 * One source for the preview (`GET`) and the press (`POST`): what the page promised is what the press
 * decides on, apart from the race the press re-evaluates on its own.
 */
export type SignupConfirmationForm = 'password' | 'button'

export const confirmationForm = (input: {
  readonly mode: 'review' | 'open'
  readonly diskGuardPassed: boolean
}): SignupConfirmationForm =>
  input.mode === 'open' && input.diskGuardPassed ? 'password' : 'button'
