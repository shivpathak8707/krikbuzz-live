import { validLine } from './ai.js'

function linesFrom(raw) {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return raw.split(/\r?\n/).filter(Boolean)
  }
}

export function batchCommentary(
  provider,
  { size = 11, wait = 28000, active = () => true } = {},
) {
  let pending = [],
    timer
  let tail = Promise.resolve()
  function flush() {
    clearTimeout(timer)
    const group = pending
    pending = []
    if (!group.length) return
    tail = tail.then(async () => {
      let lines = []
      try {
        if (active()) {
          const raw = await provider(
            'One cricket call per row in order. Rearrange its 3 exact phrases, join with punctuation. No added words. JSON array of strings only.',
            group.map(({ data: d }) => [d.matchup, d.result, d.score]),
            'commentary',
            {
              active,
              valid: (text) => {
                const calls = linesFrom(text)
                return (
                  calls.length === group.length &&
                  calls.every((line, i) => validLine(line, group[i].data))
                )
              },
            },
          )
          lines = linesFrom(raw)
          if (lines.length !== group.length) {
            if (raw) console.warn('Groq batch validation failed')
            lines = []
          }
        }
      } catch {
        console.warn('Groq batch unavailable')
      }
      group.forEach(({ resolve }, i) =>
        resolve(typeof lines[i] === 'string' ? lines[i] : null),
      )
    })
  }
  function enqueue(_, data) {
    return new Promise((resolve) => {
      pending.push({ resolve, data })
      if (pending.length === 1) timer = setTimeout(flush, wait)
      if (pending.length >= size) flush()
    })
  }
  enqueue.flush = flush
  enqueue.cancel = () => {
    clearTimeout(timer)
    for (const item of pending) item.resolve(null)
    pending = []
  }
  return enqueue
}
