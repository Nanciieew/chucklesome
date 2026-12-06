import { describe, expect, it } from 'vitest'
import { MIN_RATE_SAMPLE, summarizeStudyResults, type StudyVoteEvent } from './study-results'

const vote = (caption_id: string, vote_value: StudyVoteEvent['vote_value'], profile_id = 'p1'): StudyVoteEvent => ({
  caption_id,
  vote_value,
  profile_id,
})

describe('study results', () => {
  it('counts votes per caption, including mapped captions with no votes', () => {
    const result = summarizeStudyResults(
      [vote('a', 'funny'), vote('a', 'meh', 'p2'), vote('b', 'very funny')],
      [
        { profile_id: 'p1', ended_at: '2026-11-01T00:00:00Z' },
        { profile_id: 'p2', ended_at: null },
      ],
      ['a', 'b', 'c']
    )
    expect(result.votes).toBe(3)
    expect(result.voters).toBe(2)
    expect(result.participants).toBe(2)
    expect(result.completed).toBe(1)
    expect(result.captions.map((c) => [c.captionId, c.votes])).toEqual([
      ['a', 2],
      ['b', 1],
      ['c', 0],
    ])
    expect(result.captionsWithoutVotes).toBe(1)
    expect(result.distribution.funny).toBe(1)
  })

  it('hides rates below the minimum sample and ranks top captions by funny rate', () => {
    const many = (id: string, funny: number, total: number) =>
      Array.from({ length: total }, (_, i) =>
        vote(id, i < funny ? 'funny' : 'not funny at all', `p${i}`)
      )
    const result = summarizeStudyResults(
      [...many('small', 1, MIN_RATE_SAMPLE - 1), ...many('half', 3, 6), ...many('best', 5, 5)],
      []
    )
    expect(result.captions.find((c) => c.captionId === 'small')!.funnyRate).toBeNull()
    expect(result.top.map((c) => c.captionId)).toEqual(['best', 'half'])
    expect(result.top[1].funnyRate).toBe(50)
  })

  it('has no overall rate for a tiny sample', () => {
    expect(summarizeStudyResults([vote('a', 'funny')], []).funnyRate).toBeNull()
  })
})
