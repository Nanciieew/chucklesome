import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'
import type {
  CaptionSummary,
  OverviewActivity,
  OverviewDashboardData,
  OverviewDashboardUpdate,
  OverviewPeriod,
  OverviewSources,
  OverviewParticipation,
  OverviewResult,
  OverviewShare,
  OverviewStudy,
  OverviewStudyVote,
  OverviewTimestamp,
  OverviewVote,
} from '@/types/overview'
import {
  buildOverviewDashboard,
  getOverviewPeriod,
  rankOverviewCaptions,
} from '@/lib/overview'

type Page<T> = {
  data: T[] | null
  count: number | null
  error: { message: string } | null
}
type Table = keyof Database['public']['Tables']
type Client = SupabaseClient<Database>
const PAGE_SIZE = 1000
const PAGE_CONCURRENCY = 4

type LoadOptions = {
  signal?: AbortSignal
  onUpdate?: (data: OverviewDashboardUpdate) => void
}

/** Count once, then read bounded parallel pages without silently truncating history. */
export async function readOverviewPages<T>(
  load: (
    offset: number,
    limit: number,
    includeCount: boolean
  ) => PromiseLike<Page<T>>,
  signal?: AbortSignal
): Promise<T[]> {
  signal?.throwIfAborted()
  const first = await load(0, PAGE_SIZE, true)
  if (first.error) throw new Error(first.error.message)
  if (!first.data || first.count === null)
    throw new Error('The summary query did not return a complete count.')
  const expected = first.count
  if (!first.data.length && expected > 0)
    throw new Error('The summary query ended before all rows were returned.')
  if (first.data.length >= expected) return first.data

  // Respect a server row cap lower than PAGE_SIZE, rather than skipping rows.
  const size = first.data.length
  const pages: T[][] = [first.data]
  let nextOffset = size
  let failed = false
  async function worker() {
    while (!failed && nextOffset < expected) {
      signal?.throwIfAborted()
      const offset = nextOffset
      nextOffset += size
      try {
        const result = await load(offset, size, false)
        if (result.error) throw new Error(result.error.message)
        if (result.count !== null && result.count !== expected)
          throw new Error('The dataset changed while the summary was loading.')
        if (
          !result.data ||
          result.data.length !== Math.min(size, expected - offset)
        )
          throw new Error(
            'The summary query ended before all rows were returned.'
          )
        pages[offset / size] = result.data
      } catch (error) {
        failed = true
        throw error
      }
    }
  }
  // Wait for every worker on failure as well, so a retry cannot leave background queries running.
  const results = await Promise.allSettled(
    Array.from(
      {
        length: Math.min(PAGE_CONCURRENCY, Math.ceil((expected - size) / size)),
      },
      worker
    )
  )
  for (const result of results)
    if (result.status === 'rejected') throw result.reason
  return pages.flat()
}

/** Bound total database concurrency across all dashboard sections. */
function queryQueue(signal?: AbortSignal) {
  let active = 0
  const waiting: (() => void)[] = []
  return async <T>(load: () => PromiseLike<T>): Promise<T> => {
    if (active >= 8) await new Promise<void>((resolve) => waiting.push(resolve))
    else active++
    try {
      signal?.throwIfAborted()
      return await load()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else active--
    }
  }
}

function querySignal(signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(20_000)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

async function safe<T>(
  name: string,
  load: () => Promise<T>
): Promise<OverviewResult<T>> {
  try {
    return { data: await load(), error: null }
  } catch {
    console.error(`Overview: could not load ${name}.`)
    return { data: null, error: `Could not load ${name}.` }
  }
}

export class OverviewAccessError extends Error {
  constructor(
    message: string,
    public status: 401 | 403
  ) {
    super(message)
  }
}

export async function loadOverviewDashboard(
  client: Client,
  timeZone: string,
  now = new Date(),
  options: LoadOptions = {}
): Promise<OverviewDashboardData> {
  options.signal?.throwIfAborted()
  const load = await prepareOverviewDashboard(client, timeZone, now)
  return load(options)
}

/** Verify access and finish any session-cookie refresh before streaming headers. */
export async function prepareOverviewDashboard(
  client: Client,
  timeZone: string,
  now = new Date()
) {
  const period = getOverviewPeriod(timeZone, now)
  // This action is callable outside the admin layout. Check the signed-in user before reading metrics.
  const {
    data: { user },
    error: userError,
  } = await client.auth.getUser()
  if (userError || !user)
    throw new OverviewAccessError('Sign in to view the admin overview.', 401)
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('is_superadmin')
    .eq('id', user.id)
    .single()
  if (profileError || profile?.is_superadmin !== true)
    throw new OverviewAccessError(
      'Superadmin access is required to view the overview.',
      403
    )
  return (options: LoadOptions = {}) =>
    loadAuthorizedOverview(client, period, now, options)
}

async function loadAuthorizedOverview(
  client: Client,
  period: OverviewPeriod,
  now: Date,
  options: LoadOptions
): Promise<OverviewDashboardData> {
  const { signal, onUpdate } = options
  const run = queryQueue(signal)
  const publish = (update: OverviewDashboardUpdate) => {
    if (!signal?.aborted) onUpdate?.(update)
  }
  const read = <T>(table: Table, columns: string, order = ['id']) =>
    readOverviewPages<T>(
      (offset, limit, includeCount) =>
        run(() => {
          let query = client
            .from(table)
            .select(columns, includeCount ? { count: 'exact' } : undefined)
          for (const column of order)
            query = query.order(column, { ascending: true })
          return query
            .range(offset, offset + limit - 1)
            .abortSignal(querySignal(signal)) as unknown as PromiseLike<Page<T>>
        }),
      signal
    )
  const total = async (
    key: keyof OverviewDashboardData['totals'],
    table: 'profiles' | 'captions' | 'shares' | 'screenshots'
  ) => {
    const result = await safe(`total ${key}`, () =>
      run(async () => {
        const result = await client
          .from(table)
          .select('id', { count: 'exact', head: true })
          .abortSignal(querySignal(signal))
        if (result.error || result.count === null)
          throw new Error('Count unavailable.')
        return result.count
      })
    )
    publish({ totals: { [key]: result } })
    return result
  }
  // Schedule these first: the four totals never wait behind historical scans.
  const totalsPromise = Promise.all([
    total('users', 'profiles'),
    total('captions', 'captions'),
    total('shares', 'shares'),
    total('screenshots', 'screenshots'),
  ]).then(([users, captions, shares, screenshots]) => ({
    users,
    captions,
    shares,
    screenshots,
  }))
  const profilesPromise = safe('new users', () =>
    read<OverviewTimestamp>('profiles', 'id,created_datetime_utc')
  )
  const imagesPromise = safe('new images', () =>
    read<OverviewTimestamp>('images', 'id,created_datetime_utc')
  )
  const captionsPromise = safe('new captions', () =>
    read<OverviewTimestamp>('captions', 'id,created_datetime_utc')
  )
  const requestsPromise = safe('caption requests', () =>
    read<OverviewActivity>(
      'caption_requests',
      'id,created_datetime_utc,profile_id'
    )
  )
  const votesPromise = safe('caption votes', () =>
    read<OverviewVote>(
      'caption_votes',
      'id,created_datetime_utc,profile_id,caption_id,vote_value'
    )
  )
  const sharesPromise = safe('shares', () =>
    read<OverviewShare>(
      'shares',
      'id,created_datetime_utc,profile_id,caption_id'
    )
  )
  const screenshotsPromise = safe('screenshots', () =>
    read<OverviewTimestamp>('screenshots', 'id,created_datetime_utc')
  )
  const studiesPromise = safe('studies', () =>
    read<OverviewStudy>(
      'studies',
      'id,slug,created_datetime_utc,start_datetime_utc,end_datetime_utc,is_private'
    )
  )
  const participationsPromise = safe('study participation', () =>
    read<OverviewParticipation>(
      'study_participations',
      'profile_id,study_id,started_at',
      ['study_id', 'profile_id']
    )
  )
  const studyVotesPromise = safe('study votes', () =>
    read<OverviewStudyVote>(
      'study_caption_vote_events',
      'id,created_datetime_utc,mapping:study_caption_mappings!study_caption_vote_events_study_caption_mapping_id_fkey(study_id)'
    )
  )

  const unavailable = { data: null, error: 'Not requested.' } as const
  const unusedSources: OverviewSources = {
    profiles: unavailable,
    images: unavailable,
    captions: unavailable,
    requests: unavailable,
    votes: unavailable,
    shares: unavailable,
    screenshots: unavailable,
    studies: unavailable,
    participations: unavailable,
    studyVotes: unavailable,
    captionDetails: unavailable,
  }
  const unusedTotals: OverviewDashboardData['totals'] = {
    users: unavailable,
    captions: unavailable,
    shares: unavailable,
    screenshots: unavailable,
  }
  const summarize = (sources: Partial<OverviewSources>) =>
    buildOverviewDashboard(
      period,
      { ...unusedSources, ...sources },
      unusedTotals,
      now
    )
  const growthPromise = Promise.all([
    profilesPromise,
    imagesPromise,
    captionsPromise,
  ]).then(([profiles, images, captions]) => {
    const result = summarize({ profiles, images, captions })
    publish({ growth: result.growth })
    return result
  })
  const activityPromise = Promise.all([
    requestsPromise,
    votesPromise,
    sharesPromise,
    participationsPromise,
  ]).then(([requests, votes, shares, participations]) => {
    const result = summarize({ requests, votes, shares, participations })
    publish({ activity: result.activity })
    return result
  })
  const studyPromise = Promise.all([
    studiesPromise,
    participationsPromise,
    studyVotesPromise,
  ]).then(([studies, participations, studyVotes]) => {
    const result = summarize({ studies, participations, studyVotes })
    publish({ studies: result.studies })
    return result
  })
  const performancePromise = Promise.all([
    votesPromise,
    sharesPromise,
    screenshotsPromise,
  ]).then(async ([votes, shares, screenshots]) => {
    const ids = rankOverviewCaptions(votes.data ?? [], period).map(
      (row) => row.id
    )
    const captionDetails = await safe('caption text', async () => {
      if (!ids.length) return [] as CaptionSummary[]
      const result = await run(() =>
        client
          .from('captions')
          .select('id,content')
          .in('id', ids)
          .abortSignal(querySignal(signal))
      )
      if (result.error || !result.data)
        throw new Error('Caption details unavailable.')
      return result.data
    })
    const result = summarize({ votes, shares, screenshots, captionDetails })
    publish({ performance: result.performance })
    return result
  })
  const [totals, growth, activity, studies, performance] = await Promise.all([
    totalsPromise,
    growthPromise,
    activityPromise,
    studyPromise,
    performancePromise,
  ])
  signal?.throwIfAborted()
  // Summaries are calculated once per section; the final result reuses them.
  const earliest = [growth, activity, studies, performance].sort((a, b) =>
    a.period.days[0].localeCompare(b.period.days[0])
  )[0].period
  return {
    period: earliest,
    generatedAt: now.toISOString(),
    totals,
    growth: growth.growth,
    activity: activity.activity,
    studies: studies.studies,
    performance: performance.performance,
  }
}
