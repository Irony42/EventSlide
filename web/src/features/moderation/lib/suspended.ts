import { ApiError } from '../../../lib/http'

/**
 * The retry a failed read offers: none for a suspended client's refusal (`403 client.suspended`),
 * which lasts as long as the suspension and which no second press can change.
 */
export const retryOf = (error: Error, retry: () => void): { readonly onRetry?: () => void } =>
  error instanceof ApiError && error.code === 'client.suspended' ? {} : { onRetry: retry }
