import { Ball } from './db.js'

export function retention(value = process.env.BALL_RETENTION_COUNT) {
  // No implicit deletions for existing installations.
  const count = Number(value || 0)
  if (
    !Number.isSafeInteger(count) ||
    (count !== 0 && (count < 240 || count > 36000))
  )
    throw Error(
      'BALL_RETENTION_COUNT must be 0 or an integer from 240 to 36000',
    )
  const readers = new Set()
  let running
  function protect(since) {
    const reader = { since }
    readers.add(reader)
    return () => readers.delete(reader)
  }
  async function prune(latest) {
    if (!count || !latest || latest.seq <= count) return 0
    const limit = latest.seq - count
    // A result exists only on the terminal delivery of a completed round.
    const boundary = await Ball.findOne({
      seq: { $lte: limit },
      round: { $lt: latest.round },
      'state.result': { $exists: true },
    })
      .sort({ seq: -1 })
      .select('seq round')
      .lean()
    if (!boundary) return 0
    for (const reader of readers) if (reader.since < boundary.seq) return 0
    const result = await Ball.deleteMany({
      seq: { $lte: boundary.seq },
      round: { $lte: boundary.round },
    })
    return result.deletedCount
  }
  function schedule(latest) {
    if (!count || running) return
    running = prune(latest)
      .catch(() => console.warn('History cleanup deferred'))
      .finally(() => {
        running = null
      })
  }
  return { protect, prune, schedule }
}
