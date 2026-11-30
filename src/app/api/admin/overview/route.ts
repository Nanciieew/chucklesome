import {
  OverviewAccessError,
  prepareOverviewDashboard,
} from '@/services/overview.service'
import { getOverviewPeriod } from '@/lib/overview'
import { createClient } from '@/utils/supabase/server'
import type { OverviewStreamEvent } from '@/types/overview'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const timeZone = new URL(request.url).searchParams.get('timeZone') ?? 'UTC'
  try {
    getOverviewPeriod(timeZone)
  } catch {
    return Response.json({ error: 'Invalid time zone.' }, { status: 400 })
  }
  let load: Awaited<ReturnType<typeof prepareOverviewDashboard>>
  try {
    load = await prepareOverviewDashboard(await createClient(), timeZone)
  } catch (error) {
    return Response.json(
      {
        error:
          'The overview could not be loaded. Check your admin session and try again.',
      },
      {
        status: error instanceof OverviewAccessError ? error.status : 500,
        headers: { 'Cache-Control': 'private, no-store' },
      }
    )
  }
  const cancellation = new AbortController()
  const signal = AbortSignal.any([request.signal, cancellation.signal])
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: OverviewStreamEvent) => {
        if (!signal.aborted)
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
      }
      void load({
        signal,
        onUpdate: (data) => send({ type: 'update', data }),
      })
        .then(() => send({ type: 'done' }))
        .catch(() => {
          send({
            type: 'error',
            error:
              'The overview could not be loaded. Check your admin session and try again.',
          })
        })
        .finally(() => {
          if (!cancellation.signal.aborted) controller.close()
        })
    },
    cancel() {
      cancellation.abort()
    },
  })
  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}
