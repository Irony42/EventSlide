import { siteMetricsDailyContract } from './contracts/siteMetricsDailyContract'
import { FakeSiteMetricsDaily } from './fakeServerMonitor'

siteMetricsDailyContract('fake', async () => ({ daily: new FakeSiteMetricsDaily() }))
