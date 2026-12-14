import { describe, expect, it } from 'vitest'
import {
  buildOverviewDashboard,
  getOverviewPeriod,
  overviewDay,
  rankOverviewCaptions,
  studyStatus,
} from './overview'
import { createOverviewPreview } from './overview-preview'
import type {
  OverviewResult,
  OverviewSources,
  OverviewStudy,
  OverviewVote,
} from '@/types/overview'

const now = new Date('2026-11-12T16:00:00Z')
const period = getOverviewPeriod('UTC', now)
const ok = <T>(data: T): OverviewResult<T> => ({ data, error: null })
const empty = (): OverviewSources => ({
  profiles: ok([]),
  images: ok([]),
  captions: ok([]),
  requests: ok([]),
  votes: ok([]),
  shares: ok([]),
  screenshots: ok([]),
  studies: ok([]),
  participations: ok([]),
  studyVotes: ok([]),
  captionDetails: ok([]),
})
const totals = {
  users: ok(0),
  captions: ok(0),
  shares: ok(0),
  screenshots: ok(0),
}
const ancient = '2025-01-01T12:00:00Z'
const today = '2026-11-12T12:00:00Z'
const future = '2026-11-13T12:00:00Z'
const study = (fields: Partial<OverviewStudy> = {}): OverviewStudy => ({
  id: 1,
  slug: 'Test study',
  created_datetime_utc: ancient,
  start_datetime_utc: null,
  end_datetime_utc: null,
  is_private: false,
  ...fields,
})
const vote = (fields: Partial<OverviewVote> = {}): OverviewVote => ({
  id: 'vote',
  profile_id: 'person',
  caption_id: 'caption',
  vote_value: 1,
  created_datetime_utc: ancient,
  ...fields,
})

describe('overview historical calendar', () => {
  it('includes every calendar day from the first record through today', () => {
    const result = getOverviewPeriod('UTC', now, '2026-11-01T12:00:00Z')
    expect(result.days).toHaveLength(12)
    expect(result.days[0]).toBe('2026-11-01')
    expect(result.days.at(-1)).toBe('2026-11-12')
    expect(result.end).toBe(now.toISOString())
  })
  it.each([
    ['2026-11-03T12:00:00Z', '2026-10-27T12:00:00Z'],
    ['2026-03-10T12:00:00Z', '2026-03-03T12:00:00Z'],
  ])(
    'keeps consecutive calendar days across daylight-saving changes (%s)',
    (end, start) => {
      const result = getOverviewPeriod('America/New_York', new Date(end), start)
      expect(result.days).toHaveLength(8)
      expect(new Set(result.days).size).toBe(8)
      expect(result.days[0]).toBe(start.slice(0, 10))
      expect(result.days.at(-1)).toBe(end.slice(0, 10))
    }
  )
  it('respects timezone boundaries and validates the timezone', () => {
    expect(overviewDay('2026-11-12T01:00:00Z', 'America/New_York')).toBe(
      '2026-11-11'
    )
    expect(getOverviewPeriod('Asia/Tokyo', now).days).toEqual(['2026-11-13'])
    expect(() => getOverviewPeriod('invalid-zone', now)).toThrow()
  })
})

describe('historical growth and activity', () => {
  it('includes old records and today, zero fills gaps, and excludes future records', () => {
    const sources = empty()
    sources.profiles = ok([
      { id: 'old', created_datetime_utc: ancient },
      { id: 'today', created_datetime_utc: today },
      { id: 'now', created_datetime_utc: now.toISOString() },
      { id: 'future', created_datetime_utc: future },
    ])
    const result = buildOverviewDashboard(period, sources, totals, now)
    expect(result.growth.data?.metrics.users).toBe(3)
    expect(result.growth.data?.daily[0]).toMatchObject({
      date: '2025-01-01',
      users: 1,
    })
    expect(result.growth.data?.daily[1].users).toBe(0)
    expect(result.growth.data?.daily.at(-1)).toMatchObject({
      date: '2026-11-12',
      users: 2,
    })
    expect(result.period.days.length).toBeGreaterThan(300)
  })
  it('deduplicates people across the full history and activity types, and counts returning people by active days', () => {
    const sources = empty()
    sources.requests = ok([
      { id: 1, profile_id: 'alice', created_datetime_utc: ancient },
      { id: 2, profile_id: 'alice', created_datetime_utc: today },
      { id: 3, profile_id: null, created_datetime_utc: today },
      { id: 4, profile_id: 'future', created_datetime_utc: future },
    ])
    sources.votes = ok([
      vote({ profile_id: 'alice' }),
      vote({ id: 'bob', profile_id: 'bob', created_datetime_utc: today }),
    ])
    sources.shares = ok([
      {
        id: 5,
        profile_id: 'bob',
        caption_id: null,
        created_datetime_utc: today,
      },
    ])
    const data = buildOverviewDashboard(period, sources, totals, now)
    const active = data.activity.data!
    expect(active.total).toBe(2)
    expect(active.daily[0].users).toBe(1)
    expect(active.daily.at(-1)?.users).toBe(2)
    expect(active.dailyAverage).toBe(3 / data.period.days.length)
    expect(active.returning).toBe(1)
    expect(active.breakdown.map((item) => item.users)).toEqual([1, 2, 1, 0])
  })
  it('counts study participants as active people, deduplicated with other activity', () => {
    const sources = empty()
    sources.votes = ok([vote({ profile_id: 'alice', created_datetime_utc: today })])
    sources.participations = ok([
      { profile_id: 'alice', study_id: 1, started_at: today },
      { profile_id: 'carol', study_id: 1, started_at: ancient },
      { profile_id: 'dana', study_id: 1, started_at: future },
    ])
    const active = buildOverviewDashboard(period, sources, totals, now).activity
      .data!
    expect(active.total).toBe(2)
    expect(active.daily[0].users).toBe(1)
    expect(active.breakdown.at(-1)).toEqual({ name: 'Joined a study', users: 2 })
  })
  it('still reports activity when study participation is unavailable', () => {
    const sources = empty()
    sources.votes = ok([vote()])
    sources.participations = { data: null, error: 'denied' }
    const active = buildOverviewDashboard(period, sources, totals, now).activity
      .data!
    expect(active.total).toBe(1)
    expect(active.breakdown.map((item) => item.name)).not.toContain(
      'Joined a study'
    )
  })
  it('isolates failed sources instead of replacing unavailable metrics with zero', () => {
    const sources = empty()
    sources.votes = { data: null, error: 'Access denied' }
    const result = buildOverviewDashboard(period, sources, totals, now)
    expect(result.growth.data).not.toBeNull()
    expect(result.studies.data).not.toBeNull()
    expect(result.activity.data).toBeNull()
    expect(result.performance.data).toBeNull()
    expect(result.performance.error).toBeTruthy()
  })
})

describe('study progress', () => {
  it('classifies visibility and schedule without treating private studies as open', () => {
    expect(studyStatus(study(), now)).toBe('Open')
    expect(studyStatus(study({ is_private: true }), now)).toBe('Private')
    expect(studyStatus(study({ start_datetime_utc: future }), now)).toBe(
      'Scheduled'
    )
    expect(
      studyStatus(study({ end_datetime_utc: now.toISOString() }), now)
    ).toBe('Ended')
  })
  it('counts historical and current participants and votes, and puts open studies first', () => {
    const sources = empty()
    sources.studies = ok([study({ id: 2, is_private: true }), study()])
    sources.participations = ok([
      { study_id: 1, profile_id: 'alice', started_at: ancient },
      { study_id: 1, profile_id: 'alice', started_at: today },
      { study_id: 2, profile_id: 'alice', started_at: today },
      { study_id: 1, profile_id: 'bob', started_at: today },
      { study_id: 1, profile_id: 'future', started_at: future },
    ])
    sources.studyVotes = ok([
      { id: 1, created_datetime_utc: ancient, mapping: { study_id: 1 } },
      { id: 2, created_datetime_utc: today, mapping: { study_id: 1 } },
      { id: 3, created_datetime_utc: ancient, mapping: null },
      { id: 4, created_datetime_utc: future, mapping: { study_id: 1 } },
    ])
    const result = buildOverviewDashboard(period, sources, totals, now).studies
      .data!
    expect(result.open).toBe(1)
    expect(result.private).toBe(1)
    expect(result.participants).toBe(2)
    expect(result.votes).toBe(2)
    expect(result.rows.map((row) => row.id)).toEqual([1, 2])
    expect(result.rows[0]).toMatchObject({ participants: 2, votes: 2 })
  })
})

describe('caption performance', () => {
  it('ranks votes across all history, includes today, and excludes neutral and future votes', () => {
    const votes = [
      vote({
        id: '1',
        caption_id: 'popular',
        created_datetime_utc: ancient.replace('Z', '+00:00'),
      }),
      vote({ id: '2', caption_id: 'popular', created_datetime_utc: today }),
      vote({ id: '3', caption_id: 'popular', vote_value: -1 }),
      vote({ id: '4', caption_id: 'tiny-sample' }),
      vote({ id: '5', caption_id: 'neutral', vote_value: 0 }),
      vote({ id: '6', caption_id: 'future', created_datetime_utc: future }),
    ]
    const rows = rankOverviewCaptions(votes, period)
    expect(rows.map((row) => row.id)).toEqual(['popular', 'tiny-sample'])
    expect(rows[0]).toMatchObject({ positive: 2, negative: 1, total: 3 })
    expect(rows[0].approval).toBeCloseTo(200 / 3)
  })
  it('keeps historical vote, share and screenshot totals even when caption text is unavailable', () => {
    const sources = empty()
    expect(
      buildOverviewDashboard(period, sources, totals, now).performance.data
        ?.approval
    ).toBeNull()
    sources.votes = ok([
      vote(),
      vote({ id: 'negative', vote_value: -1, created_datetime_utc: today }),
    ])
    sources.shares = ok([
      {
        id: 1,
        profile_id: 'alice',
        caption_id: 'caption',
        created_datetime_utc: ancient,
      },
      {
        id: 2,
        profile_id: 'alice',
        caption_id: 'caption',
        created_datetime_utc: today,
      },
    ])
    sources.screenshots = ok([
      { id: 1, created_datetime_utc: ancient },
      { id: 2, created_datetime_utc: today },
      { id: 3, created_datetime_utc: future },
    ])
    sources.captionDetails = { data: null, error: 'No caption text' }
    const result = buildOverviewDashboard(period, sources, totals, now)
      .performance.data!
    expect(result.approval).toBe(50)
    expect(result.positive).toBe(1)
    expect(result.negative).toBe(1)
    expect(result.shares).toBe(2)
    expect(result.screenshots).toBe(2)
    expect(result.captions[0]).toMatchObject({ shares: 2, content: null })
    expect(result.detailsUnavailable).toBe(true)
  })
})

describe('dashboard preview', () => {
  it.each(['UTC', 'America/New_York', 'Pacific/Kiritimati'])(
    'uses the same historical calculations as live data in %s',
    (zone) => {
      const data = createOverviewPreview(zone, 'populated', now)
      expect(data.growth.data?.metrics.users).toBe(151 + 108)
      expect(data.studies.data?.open).toBe(3)
      expect(data.performance.data?.captions).toHaveLength(5)
      expect(data.activity.data?.total).toBeGreaterThan(0)
    }
  )
})
