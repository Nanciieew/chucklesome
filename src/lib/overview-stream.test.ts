import { describe, expect, it } from 'vitest'
import { readOverviewStream } from './overview-stream'
import type {
  OverviewDashboardUpdate,
  OverviewStreamEvent,
} from '@/types/overview'

const encoder = new TextEncoder()
const encode = (event: OverviewStreamEvent) =>
  encoder.encode(`${JSON.stringify(event)}\n`)

describe('overview streaming updates', () => {
  it('renders a total before the response finishes and handles split UTF-8 records', async () => {
    let streamController!: ReadableStreamDefaultController<Uint8Array>
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller
        },
      })
    )
    const updates: OverviewDashboardUpdate[] = []
    let firstUpdate!: () => void
    const first = new Promise<void>((resolve) => {
      firstUpdate = resolve
    })
    const result = readOverviewStream(response, (update) => {
      updates.push(update)
      firstUpdate()
    })
    streamController.enqueue(
      encode({
        type: 'update',
        data: { totals: { users: { data: 125, error: null } } },
      })
    )
    await first
    expect(updates[0].totals?.users?.data).toBe(125)
    const bytes = encode({
      type: 'update',
      data: { activity: { data: null, error: 'Données unavailable' } },
    })
    for (let index = 0; index < bytes.length; index += 2)
      streamController.enqueue(bytes.slice(index, index + 2))
    streamController.enqueue(encode({ type: 'done' }))
    streamController.close()
    await result
    expect(updates[1].activity?.error).toBe('Données unavailable')
  })
  it('reports a broken connection instead of leaving missing sections loading indefinitely', async () => {
    await expect(
      readOverviewStream(
        new Response(encode({ type: 'update', data: {} })),
        () => {}
      )
    ).rejects.toThrow('before loading finished')
  })
  it('surfaces server errors and unsuccessful HTTP responses', async () => {
    await expect(
      readOverviewStream(
        new Response(encode({ type: 'error', error: 'Sign in again.' })),
        () => {}
      )
    ).rejects.toThrow('Sign in again')
    await expect(
      readOverviewStream(new Response('', { status: 401 }), () => {})
    ).rejects.toThrow('request failed')
  })
})
