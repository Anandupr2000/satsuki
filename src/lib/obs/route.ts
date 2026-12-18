import { captureError, categoryForRoute, isExpected, type ErrorCategory } from './capture'

/** Wraps a route handler: unexpected exceptions are captured (non-blocking) and re-thrown unchanged. 4xx outcomes are ignored. */
export function withCapture<A extends unknown[], R>(module: string, handler: (...args: A) => Promise<R>, category?: ErrorCategory) {
  return async (...args: A): Promise<R> => {
    try {
      const res: any = await handler(...args)
      if (res && typeof res === 'object' && typeof res.status === 'number' && res.status >= 500) {
        const url = (args[0] as any)?.url ? new URL((args[0] as any).url).pathname : module
        captureError({ category: category ?? categoryForRoute(url), severity: 'error', module, operation: url, message: `Response ${res.status}`, context: { route: url, statusCode: res.status } })
      }
      return res
    } catch (e) {
      if (!isExpected(e)) {
        const url = (args[0] as any)?.url ? new URL((args[0] as any).url).pathname : module
        captureError({ category: category ?? categoryForRoute(url), severity: 'error', module, operation: url, error: e, context: { route: url } })
      }
      throw e
    }
  }
}
