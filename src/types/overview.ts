import type { Database } from '@/types/supabase'
import type { StudySchedule, StudyVisibility } from '@/lib/study-status'

type Row<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']
export type OverviewResult<T> =
  | { data: T; error: null }
  | { data: null; error: string }
export type GrowthMetric = 'users' | 'images' | 'captions'
export type OverviewPeriod = {
  timeZone: string
  end: string
  days: string[]
}
export type OverviewTimestamp = {
  id: string | number
  created_datetime_utc: string
}
export type OverviewActivity = OverviewTimestamp & { profile_id: string | null }
export type OverviewVote = OverviewActivity &
  Pick<Row<'caption_votes'>, 'caption_id' | 'vote_value'>
export type OverviewShare = OverviewActivity & { caption_id: string | null }
export type OverviewStudy = Pick<
  Row<'studies'>,
  | 'id'
  | 'slug'
  | 'created_datetime_utc'
  | 'start_datetime_utc'
  | 'end_datetime_utc'
  | 'is_private'
>
export type OverviewParticipation = Pick<
  Row<'study_participations'>,
  'profile_id' | 'study_id' | 'started_at'
>
export type OverviewStudyVote = OverviewTimestamp & {
  mapping: { study_id: number } | null
}
export type CaptionSummary = Pick<Row<'captions'>, 'id' | 'content'>
export type OverviewSources = {
  profiles: OverviewResult<OverviewTimestamp[]>
  images: OverviewResult<OverviewTimestamp[]>
  captions: OverviewResult<OverviewTimestamp[]>
  requests: OverviewResult<OverviewActivity[]>
  votes: OverviewResult<OverviewVote[]>
  shares: OverviewResult<OverviewShare[]>
  screenshots: OverviewResult<OverviewTimestamp[]>
  studies: OverviewResult<OverviewStudy[]>
  participations: OverviewResult<OverviewParticipation[]>
  studyVotes: OverviewResult<OverviewStudyVote[]>
  captionDetails: OverviewResult<CaptionSummary[]>
}
export type GrowthSeriesPoint = { date: string } & Record<GrowthMetric, number>
export type StudyProgressRow = {
  id: number
  name: string
  schedule: StudySchedule
  visibility: StudyVisibility
  participants: number
  votes: number
}
export type CaptionPerformanceRow = {
  id: string
  content: string | null
  positive: number
  negative: number
  total: number
  approval: number | null
  shares: number
}

export type OverviewDashboardData = {
  period: OverviewPeriod
  generatedAt: string
  totals: Record<
    'users' | 'captions' | 'shares' | 'screenshots',
    OverviewResult<number>
  >
  growth: OverviewResult<{
    metrics: Record<GrowthMetric, number>
    daily: GrowthSeriesPoint[]
  }>
  activity: OverviewResult<{
    total: number
    dailyAverage: number
    returning: number
    daily: { date: string; users: number }[]
    breakdown: { name: string; users: number }[]
  }>
  studies: OverviewResult<{
    /** Public and running: the studies participants can vote in right now. */
    live: number
    schedule: Record<StudySchedule, number>
    visibility: Record<StudyVisibility, number>
    participants: number
    votes: number
    rows: StudyProgressRow[]
  }>
  performance: OverviewResult<{
    positive: number
    negative: number
    approval: number | null
    shares: number
    screenshots: number
    daily: { date: string; positive: number; negative: number }[]
    captions: CaptionPerformanceRow[]
    detailsUnavailable: boolean
  }>
}

export type OverviewDashboardUpdate = Partial<
  Omit<OverviewDashboardData, 'totals'>
> & {
  totals?: Partial<OverviewDashboardData['totals']>
}

export type OverviewStreamEvent =
  | { type: 'update'; data: OverviewDashboardUpdate }
  | { type: 'done' }
  | { type: 'error'; error: string }
