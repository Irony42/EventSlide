import type { BoxFactsReader } from '../../application/ports/boxFactsReader'
import type { BoxFacts } from '../../domain/site/diagnostic'

/**
 * The box's facts, fixed at boot. The composition root derives each boolean from the configuration and
 * from the boot-time ffmpeg probe, so nothing here reads the environment, the disk or the network: the
 * secrets stay in the config and only a yes or a no is handed over.
 */
export const staticBoxFacts = (facts: BoxFacts): BoxFactsReader => ({ read: () => ({ ...facts }) })
