import type { ScriptMomentKind } from '../../../lib/wallMoments'
import { playFeu } from './feu'
import { playHalloween } from './halloween'
import { playMaries } from './maries'
import { playRideau } from './rideau'
import { playSante } from './sante'
import { playTournee } from './tournee'
import { playValentine } from './valentine'
import type { MomentScript } from './kit'

/** The script of each moment drawn from one: the registry's type fails the build when a kind has none. */
export const SCRIPTS: { readonly [K in ScriptMomentKind]: MomentScript } = {
  halloween: playHalloween,
  valentine: playValentine,
  tournee: playTournee,
  sante: playSante,
  maries: playMaries,
  rideau: playRideau,
  feu: playFeu,
}
