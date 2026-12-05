import { hostFeedbackRepositoryContract } from './contracts/hostFeedbackRepositoryContract'
import { FakeHostFeedbackRepository } from './fakeHostFeedbackRepository'

hostFeedbackRepositoryContract('fake', async () => ({
  repository: new FakeHostFeedbackRepository(),
}))
