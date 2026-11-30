import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'
import {
  OverviewAccessError,
  prepareOverviewDashboard,
} from '@/services/overview.service'
import type { OverviewDashboardData } from '@/types/overview'

vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(async () => ({})),
}))
vi.mock('@/services/overview.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/overview.service')>()),
  prepareOverviewDashboard: vi.fn(),
}))
const prepare = vi.mocked(prepareOverviewDashboard)
const load = vi.fn<Awaited<ReturnType<typeof prepareOverviewDashboard>>>()

beforeEach(() => {
  vi.resetAllMocks()
  prepare.mockResolvedValue(load)
})

describe('overview stream endpoint', () => {
  it('streams early updates without waiting for the dashboard and forbids shared caching', async () => {
    let release!: () => void
    const finished = new Promise<void>((resolve) => {
      release = resolve
    })
    load.mockImplementation(async (options) => {
      options?.onUpdate?.({ totals: { users: { data: 12, error: null } } })
      await finished
      return {} as OverviewDashboardData
    })
    const response = await GET(
      new Request('http://localhost/api/admin/overview?timeZone=UTC')
    )
    expect(response.headers.get('cache-control')).toContain('private, no-store')
    const reader = response.body!.getReader()
    const first = await reader.read()
    expect(new TextDecoder().decode(first.value)).toContain(
      '"users":{"data":12'
    )
    release()
    let remaining = ''
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      remaining += new TextDecoder().decode(value)
    }
    expect(remaining).toContain('"type":"done"')
  })
  it('cancels database work when the client leaves', async () => {
    let release!: () => void
    const finished = new Promise<void>((resolve) => {
      release = resolve
    })
    load.mockImplementation(async () => {
      await finished
      return {} as OverviewDashboardData
    })
    const response = await GET(
      new Request('http://localhost/api/admin/overview')
    )
    const signal = load.mock.calls[0][0]?.signal
    await response.body!.cancel()
    expect(signal?.aborted).toBe(true)
    release()
  })
  it.each([401, 403] as const)(
    'rejects unauthorized requests with HTTP %s before streaming',
    async (status) => {
      prepare.mockRejectedValue(
        new OverviewAccessError('Access denied.', status)
      )
      const response = await GET(
        new Request('http://localhost/api/admin/overview')
      )
      expect(response.status).toBe(status)
      expect(load).not.toHaveBeenCalled()
    }
  )
  it('returns an error event when authorization or loading fails', async () => {
    load.mockRejectedValue(new Error('Superadmin access is required.'))
    const response = await GET(
      new Request('http://localhost/api/admin/overview')
    )
    const text = await response.text()
    expect(text).toContain('"type":"error"')
    expect(text).not.toContain('"type":"update"')
  })
  it('rejects invalid timezones before starting database work', async () => {
    const response = await GET(
      new Request('http://localhost/api/admin/overview?timeZone=invalid')
    )
    expect(response.status).toBe(400)
    expect(prepare).not.toHaveBeenCalled()
  })
})
