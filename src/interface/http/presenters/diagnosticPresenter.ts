import type { Diagnostic } from '../../../application/usecases/site/getDiagnostic'
import type { SiteDiagnosticCheckDto, SiteDiagnosticDto } from './dto'

const toCheck = (check: Diagnostic['checks'][number]): SiteDiagnosticCheckDto => ({
  id: check.id,
  state: check.state,
})

/** Closed ids and states only: nothing of the configuration's values is copied. */
export const toSiteDiagnosticDto = (diagnostic: Diagnostic): SiteDiagnosticDto => ({
  checks: diagnostic.checks.map(toCheck),
})
