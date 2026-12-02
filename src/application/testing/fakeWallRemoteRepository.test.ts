import { wallRemoteRepositoryContract } from './contracts/wallRemoteRepositoryContract'
import { FakeWallRemoteRepository } from './fakeWallRemoteRepository'

wallRemoteRepositoryContract('fake', async () => ({ repo: new FakeWallRemoteRepository() }))
