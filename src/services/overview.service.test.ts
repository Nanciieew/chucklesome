import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'
import type { OverviewDashboardUpdate } from '@/types/overview'
import { loadOverviewDashboard, readOverviewPages } from './overview.service'

describe('overview query pagination', () => {
  it('loads all records even when the server returns fewer than the requested page size', async () => {
    const all = Array.from({ length: 1205 }, (_, id) => ({ id }))
    const load = vi.fn(async (offset: number) => ({
      data: all.slice(offset, offset + 200),
      count: all.length,
      error: null,
    }))
    const result = await readOverviewPages(load)
    expect(result).toHaveLength(1205)
    expect(load.mock.calls.map((call) => call[0])).toEqual([
      0, 200, 400, 600, 800, 1000, 1200,
    ])
  })
  it('counts once and reads concurrent pages in stable order, even if they finish out of order', async () => {
    const pending = new Map<number, () => void>()
    const load = vi.fn(
      async (offset: number, limit: number, includeCount: boolean) => {
        if (offset)
          await new Promise<void>((resolve) => pending.set(offset, resolve))
        return {
          data: Array.from(
            { length: Math.min(limit, 5000 - offset) },
            (_, index) => offset + index
          ),
          count: includeCount ? 5000 : null,
          error: null,
        }
      }
    )
    const result = readOverviewPages(load)
    await vi.waitFor(() => expect(pending.size).toBe(4))
    expect(load.mock.calls.map(([offset, , count]) => [offset, count])).toEqual(
      [
        [0, true],
        [1000, false],
        [2000, false],
        [3000, false],
        [4000, false],
      ]
    )
    for (const offset of [4000, 2000, 3000, 1000]) pending.get(offset)!()
    expect(await result).toEqual(Array.from({ length: 5000 }, (_, i) => i))
  })
  it('does not start requests for an already cancelled page load', async () => {
    const controller = new AbortController()
    controller.abort()
    const load = vi.fn()
    await expect(readOverviewPages(load, controller.signal)).rejects.toThrow()
    expect(load).not.toHaveBeenCalled()
  })
  it('does not cap historical datasets at 100,000 records', async () => {
    const count = 100_001
    const result = await readOverviewPages(async (offset, limit) => ({
      data: Array.from(
        { length: Math.min(limit, count - offset) },
        (_, index) => ({ id: offset + index })
      ),
      count,
      error: null,
    }))
    expect(result).toHaveLength(count)
    expect(result.at(-1)?.id).toBe(100_000)
  })
  it('rejects truncated, failed, and changing datasets', async () => {
    await expect(
      readOverviewPages(async () => ({ data: [], count: 1205, error: null }))
    ).rejects.toThrow('before all rows')
    await expect(
      readOverviewPages(async () => ({
        data: null,
        count: null,
        error: { message: 'Permission denied' },
      }))
    ).rejects.toThrow('Permission denied')
    const load = vi
      .fn()
      .mockResolvedValueOnce({ data: [{ id: 1 }], count: 2, error: null })
      .mockResolvedValueOnce({ data: [{ id: 2 }], count: 3, error: null })
    await expect(readOverviewPages(load)).rejects.toThrow('dataset changed')
  })
  it('accepts a successfully empty dataset but requires an exact count', async () => {
    await expect(
      readOverviewPages(async () => ({ data: [], count: 0, error: null }))
    ).resolves.toEqual([])
    await expect(
      readOverviewPages(async () => ({ data: [], count: null, error: null }))
    ).rejects.toThrow('complete count')
  })
})

function client(
  superadmin = true,
  user: { id: string } | null = { id: 'acting-user' },
  waitForVotes?: Promise<void>
) {
  const calls: {
    table: string
    filters: [string, string, unknown][]
    order: string[]
    select?: string
    head?: boolean
  }[] = []
  const from = vi.fn((table: string) => {
    const call: (typeof calls)[number] = { table, filters: [], order: [] }
    calls.push(call)
    const query = {
      select: vi.fn((select: string, options?: { head?: boolean }) => {
        call.select = select
        call.head = options?.head
        return query
      }),
      eq: vi.fn((column: string, value: unknown) => {
        call.filters.push(['eq', column, value])
        return query
      }),
      gte: vi.fn((column: string, value: unknown) => {
        call.filters.push(['gte', column, value])
        return query
      }),
      lt: vi.fn((column: string, value: unknown) => {
        call.filters.push(['lt', column, value])
        return query
      }),
      order: vi.fn((column: string) => {
        call.order.push(column)
        return query
      }),
      range: vi.fn(() => query),
      in: vi.fn(() => query),
      single: vi.fn(async () => ({
        data: { is_superadmin: superadmin },
        error: null,
      })),
      abortSignal: vi.fn(async () => {
        if (table === 'caption_votes') await waitForVotes
        return { data: [], count: 0, error: null }
      }),
    }
    return query
  })
  const value = {
    from,
    auth: { getUser: vi.fn(async () => ({ data: { user }, error: null })) },
  }
  return { value: value as unknown as SupabaseClient<Database>, calls, from }
}

describe('JWT-scoped overview reads', () => {
  it('requires a signed-in user before making any table query', async () => {
    const mock = client(false, null)
    await expect(loadOverviewDashboard(mock.value, 'UTC')).rejects.toThrow(
      'Sign in'
    )
    expect(mock.from).not.toHaveBeenCalled()
  })
  it('denies non-admins before reading activity or aggregates', async () => {
    const mock = client(false)
    await expect(loadOverviewDashboard(mock.value, 'UTC')).rejects.toThrow(
      'Superadmin'
    )
    expect(mock.calls).toEqual([
      {
        table: 'profiles',
        filters: [['eq', 'id', 'acting-user']],
        order: [],
        select: 'is_superadmin',
        head: undefined,
      },
    ])
  })
  it('publishes totals, growth, and study results while a slow vote table is still loading', async () => {
    let release!: () => void
    const waitForVotes = new Promise<void>((resolve) => {
      release = resolve
    })
    const mock = client(true, { id: 'acting-user' }, waitForVotes)
    const updates: OverviewDashboardUpdate[] = []
    let completed = false
    const result = loadOverviewDashboard(
      mock.value,
      'UTC',
      new Date('2026-11-03T12:00:00Z'),
      {
        onUpdate: (update) => updates.push(update),
      }
    ).then((data) => {
      completed = true
      return data
    })
    try {
      await vi.waitFor(() => {
        expect(updates.some((item) => item.growth)).toBe(true)
        expect(updates.some((item) => item.studies)).toBe(true)
        expect(updates.filter((item) => item.totals)).toHaveLength(4)
      })
      expect(completed).toBe(false)
      expect(updates.some((item) => item.activity || item.performance)).toBe(
        false
      )
    } finally {
      release()
      await result
    }
    expect(updates.some((item) => item.activity)).toBe(true)
    expect(updates.some((item) => item.performance)).toBe(true)
  })
  it('reads the full history with stable pagination and only the supplied user client', async () => {
    const mock = client()
    const result = await loadOverviewDashboard(
      mock.value,
      'America/New_York',
      new Date('2026-11-03T12:00:00Z')
    )
    expect(result.growth.data?.metrics.users).toBe(0)
    const recent = mock.calls.find((call) => call.table === 'caption_requests')!
    expect(recent.filters).toEqual([])
    for (const call of mock.calls.filter(
      (call) => call.select !== 'is_superadmin'
    )) {
      expect(call.filters).toEqual([])
    }
    expect(recent.order).toEqual(['id'])
    expect(
      mock.calls.find((call) => call.table === 'study_participations')?.order
    ).toEqual(['study_id', 'profile_id'])
    expect(mock.calls.filter((call) => call.head)).toHaveLength(4)
  })
})
