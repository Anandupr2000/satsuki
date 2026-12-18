import type { Instrumentation } from 'next'

// OBS-01: unhandled server errors (render, route handler, server action) are captured, redacted and stored. Never blocks the response.
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  try {
    const { captureError, categoryForRoute, isExpected } = await import('./lib/obs/capture')
    if (isExpected(err)) return
    const path = String(request.path || '').split('?')[0]
    captureError({ category: categoryForRoute(path), severity: 'error', module: `next:${context.routeType}`, operation: String(context.routePath || path).slice(0, 120), error: err, context: { route: path, method: request.method } })
  } catch { /* the logger must never raise */ }
}
