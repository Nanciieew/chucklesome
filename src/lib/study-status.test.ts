import { describe, expect, it } from 'vitest'
import { isStudyLive, studySchedule, studyVisibility } from './study-status'

const now = new Date('2026-11-12T16:00:00Z')
const study = (overrides = {}) => ({
  start_datetime_utc: '2026-11-01T00:00:00Z',
  end_datetime_utc: null,
  is_private: false,
  ...overrides,
})

describe('study status', () => {
  it('keeps schedule independent of visibility', () => {
    const endedPrivate = study({
      is_private: true,
      end_datetime_utc: '2026-11-10T00:00:00Z',
    })
    expect(studySchedule(endedPrivate, now)).toBe('Ended')
    expect(studyVisibility(endedPrivate)).toBe('Private')
    expect(isStudyLive(endedPrivate, now)).toBe(false)
  })
  it('classifies running, scheduled and ended studies', () => {
    expect(studySchedule(study(), now)).toBe('Running')
    expect(
      studySchedule(study({ start_datetime_utc: '2026-11-13T00:00:00Z' }), now)
    ).toBe('Scheduled')
    expect(
      studySchedule(study({ end_datetime_utc: now.toISOString() }), now)
    ).toBe('Ended')
  })
  it('is live only when public and running', () => {
    expect(isStudyLive(study(), now)).toBe(true)
    expect(isStudyLive(study({ is_private: true }), now)).toBe(false)
  })
})
