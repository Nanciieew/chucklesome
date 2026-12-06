// Visibility (who can see a study) and schedule (when it runs) are separate
// axes: a study can be private and ended at the same time, so they are never
// collapsed into a single status.
export type StudySchedule = 'Running' | 'Scheduled' | 'Ended'
export type StudyVisibility = 'Public' | 'Private'

type StudyTiming = {
  start_datetime_utc: string | null
  end_datetime_utc: string | null
  is_private: boolean | null
}

export function studySchedule(study: StudyTiming, now = new Date()): StudySchedule {
  const time = now.getTime()
  if (study.end_datetime_utc && Date.parse(study.end_datetime_utc) <= time)
    return 'Ended'
  if (study.start_datetime_utc && Date.parse(study.start_datetime_utc) > time)
    return 'Scheduled'
  return 'Running'
}

export function studyVisibility(study: StudyTiming): StudyVisibility {
  return study.is_private ? 'Private' : 'Public'
}

/** Participants can vote only while a study is public and running. */
export function isStudyLive(study: StudyTiming, now = new Date()): boolean {
  return studyVisibility(study) === 'Public' && studySchedule(study, now) === 'Running'
}

export const scheduleStyle: Record<StudySchedule, string> = {
  Running: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  Scheduled: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  Ended: 'bg-slate-500/10 text-slate-600 dark:text-slate-400',
}

export const visibilityStyle: Record<StudyVisibility, string> = {
  Public: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  Private: 'bg-violet-500/10 text-violet-700 dark:text-violet-400',
}
