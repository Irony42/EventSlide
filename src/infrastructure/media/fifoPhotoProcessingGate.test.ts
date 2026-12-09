import { photoProcessingGateContract } from '../../application/testing/contracts/photoProcessingGateContract'
import { createFifoPhotoProcessingGate } from './fifoPhotoProcessingGate'

photoProcessingGateContract('fifo semaphore', (limit) => createFifoPhotoProcessingGate({ limit }))
