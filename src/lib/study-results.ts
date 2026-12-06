import type { Database } from '@/types/supabase'

export type StudyVoteValue = Database['public']['Enums']['study_vote_value']

export const STUDY_VOTE_LEVELS: {
  value: StudyVoteValue
  label: string
  funny: boolean
  color: string
}[] = [
  { value: 'very funny', label: 'Very funny', funny: true, color: '#047857' },
  { value: 'funny', label: 'Funny', funny: true, color: '#34d399' },
  { value: 'meh', label: 'Meh', funny: false, color: '#cbd5e1' },
  { value: 'not very funny', label: 'Not very funny', funny: false, color: '#fb7185' },
  { value: 'not funny at all', label: 'Not funny at all', funny: false, color: '#be123c' },
  { value: 'didnt get it', label: "Didn't get it", funny: false, color: '#a78bfa' },
]

/** Rates from fewer votes than this swing too much to compare captions. */
export const MIN_RATE_SAMPLE = 5

export type StudyVoteEvent = {
  caption_id: string
  vote_value: StudyVoteValue
  profile_id: string
}
export type StudyParticipant = { profile_id: string; ended_at: string | null }

export type StudyCaptionResult = {
  captionId: string
  votes: number
  funny: number
  /** Share of votes that were "funny" or "very funny"; null below MIN_RATE_SAMPLE. */
  funnyRate: number | null
  counts: Record<StudyVoteValue, number>
}

export type StudyResults = {
  votes: number
  voters: number
  participants: number
  completed: number
  funnyRate: number | null
  distribution: Record<StudyVoteValue, number>
  /** Every mapped caption (and any voted caption no longer mapped), most votes first. */
  captions: StudyCaptionResult[]
  /** Highest funny rate among captions with enough votes to compare. */
  top: StudyCaptionResult[]
  captionsWithoutVotes: number
}

const emptyCounts = () =>
  Object.fromEntries(STUDY_VOTE_LEVELS.map((level) => [level.value, 0])) as Record<
    StudyVoteValue,
    number
  >
const FUNNY = new Set(
  STUDY_VOTE_LEVELS.filter((level) => level.funny).map((level) => level.value)
)
const rate = (part: number, total: number) =>
  total >= MIN_RATE_SAMPLE ? (part / total) * 100 : null

export function summarizeStudyResults(
  events: StudyVoteEvent[],
  participants: StudyParticipant[],
  mappedCaptionIds: string[] = [],
  topCount = 5
): StudyResults {
  const byCaption = new Map<string, StudyCaptionResult>()
  const row = (captionId: string) => {
    let result = byCaption.get(captionId)
    if (!result) {
      result = { captionId, votes: 0, funny: 0, funnyRate: null, counts: emptyCounts() }
      byCaption.set(captionId, result)
    }
    return result
  }
  for (const id of mappedCaptionIds) row(id)

  const distribution = emptyCounts()
  const voters = new Set<string>()
  let funny = 0
  for (const event of events) {
    if (!(event.vote_value in distribution)) continue
    const result = row(event.caption_id)
    result.votes++
    result.counts[event.vote_value]++
    distribution[event.vote_value]++
    voters.add(event.profile_id)
    if (FUNNY.has(event.vote_value)) {
      result.funny++
      funny++
    }
  }
  const captions = [...byCaption.values()]
  for (const caption of captions) caption.funnyRate = rate(caption.funny, caption.votes)
  captions.sort(
    (a, b) => b.votes - a.votes || a.captionId.localeCompare(b.captionId)
  )
  const top = captions
    .filter((caption) => caption.funnyRate !== null)
    .sort(
      (a, b) =>
        b.funnyRate! - a.funnyRate! ||
        b.votes - a.votes ||
        a.captionId.localeCompare(b.captionId)
    )
    .slice(0, topCount)
  const people = new Set(participants.map((participant) => participant.profile_id))
  const completed = new Set(
    participants
      .filter((participant) => participant.ended_at)
      .map((participant) => participant.profile_id)
  )
  const votes = Object.values(distribution).reduce((sum, n) => sum + n, 0)
  return {
    votes,
    voters: voters.size,
    participants: people.size,
    completed: completed.size,
    funnyRate: rate(funny, votes),
    distribution,
    captions,
    top,
    captionsWithoutVotes: captions.filter((caption) => caption.votes === 0).length,
  }
}
