// One promise per delivery. A late or malformed item cannot annotate another ball.
export function batchCommentary(provider, { size = 4, wait = 8000 } = {}) {
  let pending = [],
    timer
  async function flush() {
    clearTimeout(timer)
    const group = pending
    pending = []
    if (!group.length) return
    let lines = []
    try {
      const raw = await provider(
        'Compose one cricket call for each row in order. Use all three phrases of each row exactly once, unchanged, in any order. Separate with punctuation. Return only a JSON array of strings, no extra facts.',
        group.map((x) => [x.data.matchup, x.data.result, x.data.score]),
      )
      if (raw) {
        try {
          lines = JSON.parse(raw)
        } catch {
          lines = raw.split(/\r?\n/).filter(Boolean)
        }
        if (!Array.isArray(lines) || lines.length !== group.length) {
          console.warn('Groq batch validation failed')
          lines = []
        }
      }
    } catch {
      console.warn('Groq batch unavailable')
    }
    group.forEach(({ resolve }, i) =>
      resolve(typeof lines[i] === 'string' ? lines[i] : null),
    )
  }
  return function enqueue(_, data) {
    return new Promise((resolve) => {
      pending.push({ resolve, data })
      if (pending.length === 1) timer = setTimeout(flush, wait)
      if (pending.length >= size) void flush()
    })
  }
}
