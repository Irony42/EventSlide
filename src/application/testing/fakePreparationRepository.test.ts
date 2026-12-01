import { asEventId } from '../../domain/shared/ids'
import {
  CONTRACT_EVENTS,
  preparationRepositoryContract,
} from './contracts/preparationRepositoryContract'
import { FakePreparationRepository } from './fakePreparationRepository'

preparationRepositoryContract('fake', async () => ({
  repository: new FakePreparationRepository().withEvents(...CONTRACT_EVENTS.map(asEventId)),
}))
