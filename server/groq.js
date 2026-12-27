const endpoint = 'https://api.groq.com/openai/v1/chat/completions'
export const defaultModel = 'openai/gpt-oss-20b'

export function createGroq({
  request = fetch,
  now = Date.now,
  env = process.env,
  warn = console.warn,
} = {}) {
  let retryAt = Number(env.GROQ_RETRY_AT_MS) || 0
  let failures = 0
  let active = 0
  function fallback(reason, delay) {
    failures = Math.min(6, failures + 1)
    const ms = delay ?? 1000 * 2 ** failures
    retryAt = Math.max(retryAt, now() + ms)
    warn(
      'Groq ' +
        reason +
        '; using local fallback for ' +
        Math.ceil(ms / 1000) +
        's',
    )
    return null
  }
  return async function groq(prompt, data) {
    const key = env.GROQ_API_KEY?.trim()
    if (!key || now() < retryAt || active >= 4) return null
    const model = env.GROQ_MODEL?.trim() || defaultModel
    active++
    try {
      const response = await request(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(6500),
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_completion_tokens: 512,
          ...(model.startsWith('openai/gpt-oss-')
            ? { reasoning_effort: 'low', include_reasoning: false }
            : {}),
          messages: [
            { role: 'system', content: prompt },
            { role: 'user', content: JSON.stringify(data) },
          ],
        }),
      })
      if (!response.ok) {
        const status = response.status
        let delay
        if (status === 429) {
          const value = response.headers.get('retry-after')
          const ms =
            value &&
            (/^\d+(\.\d+)?$/.test(value)
              ? Number(value) * 1000
              : Date.parse(value) - now())
          delay = ms > 0 ? Math.max(1000, ms) : 60000
        } else if ([400, 401, 403, 404].includes(status)) delay = 60000
        return fallback('HTTP ' + status, delay)
      }
      const choice = (await response.json()).choices?.[0]
      const content = choice?.message?.content
      if (
        typeof content !== 'string' ||
        !content.trim() ||
        choice.finish_reason === 'length'
      )
        return fallback('incomplete response')
      failures = 0
      return content
        .trim()
        .replace(/^`{3}(?:json|text)?\s*([\s\S]*?)\s*`{3}$/i, '$1')
        .trim()
    } catch (error) {
      return fallback(
        error.name === 'TimeoutError' ? 'timeout' : 'request failed',
      )
    } finally {
      active--
    }
  }
}
export const groq = createGroq()
