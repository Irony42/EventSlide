import { albumBookDraftRepositoryContract } from './contracts/albumBookDraftRepositoryContract'
import { FakeAlbumBookDraftRepository } from './fakeAlbumBookDraftRepository'

albumBookDraftRepositoryContract('fake', async () => ({ repo: new FakeAlbumBookDraftRepository() }))
