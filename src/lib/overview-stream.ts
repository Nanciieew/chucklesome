import type {
  OverviewDashboardUpdate,
  OverviewStreamEvent,
} from '@/types/overview'

/** Process updates immediately, even when network chunks split a JSON record. */
export async function readOverviewStream(
  response: Response,
  onUpdate: (update: OverviewDashboardUpdate) => void
): Promise<void> {
  if (!response.ok || !response.body)
    throw new Error('Overview request failed.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let complete = false
  const process = (line: string) => {
    if (!line.trim()) return
    const event = JSON.parse(line) as OverviewStreamEvent
    if (event.type === 'error') throw new Error(event.error)
    if (event.type === 'update') onUpdate(event.data)
    if (event.type === 'done') complete = true
  }
  try {
    while (true) {
      const { value, done } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      let newline: number
      while ((newline = buffer.indexOf('\n')) >= 0) {
        process(buffer.slice(0, newline))
        buffer = buffer.slice(newline + 1)
      }
      if (done) break
    }
    process(buffer)
    if (!complete)
      throw new Error('The overview connection ended before loading finished.')
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
