import { signupDiskThreshold } from '../domain/signups/signupDiskGuard'
import { makeSignupDiskGuardCheck } from '../application/usecases/signups/signupDiskGuardCheck'
import { makeGetServerStatus } from '../application/usecases/site/getServerStatus'
import { makeRecordServerSample } from '../application/usecases/site/recordServerSample'
import type { Adapters, UseCasePolicy } from './usecases'

/**
 * The operator's server monitor (spec 44, track S): the read behind `GET /api/site/server` and the
 * minute sample the composition root's timer takes. Its own slice, so that the monitor's wiring touches
 * `usecases.ts` in one line.
 */
export const serverMonitorUseCases = (adapters: Adapters, policy: UseCasePolicy) => {
  const monitor = adapters.serverMonitor
  const signupGuard = makeSignupDiskGuardCheck({
    disk: adapters.diskSpace,
    mediaDiskPath: policy.signup.mediaDiskPath,
    otherDiskPaths: policy.signup.otherDiskPaths,
    minFreeDiskBytes: policy.signup.minFreeDiskBytes,
    headroomClients: policy.signup.diskHeadroomClients,
  })

  return {
    getServerStatus: makeGetServerStatus({
      probe: monitor.probe,
      http: monitor.http,
      load: monitor.load,
      facts: monitor.facts,
      wallOwners: monitor.wallOwners,
      history: monitor.history,
      daily: monitor.daily,
      mailBudget: adapters.mailBudget,
      boxFacts: adapters.boxFacts,
      signupGuard,
      clock: adapters.clock,
      appVersion: policy.serverMonitor.appVersion,
      minFreeDiskBytes: policy.signup.minFreeDiskBytes,
      signupRequiredBytes: signupDiskThreshold({
        minFreeDiskBytes: policy.signup.minFreeDiskBytes,
        headroomClients: policy.signup.diskHeadroomClients,
      }),
      mailDailyCap: policy.serverMonitor.mailDailyCap,
    }),
    /** No route reaches it: the sampler's timer calls it every minute. */
    recordServerSample: makeRecordServerSample({
      probe: monitor.probe,
      history: monitor.history,
      daily: monitor.daily,
      clock: adapters.clock,
    }),
  }
}
