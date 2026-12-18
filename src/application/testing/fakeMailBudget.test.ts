import { mailBudgetContract } from './contracts/mailBudgetContract'
import { FakeMailBudget } from './fakeMailBudget'

mailBudgetContract('fake', async (maxPerDay, guestMaxPerDay) => ({
  budget: new FakeMailBudget(maxPerDay, guestMaxPerDay ?? null),
}))
