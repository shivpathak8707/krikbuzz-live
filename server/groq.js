import { createHash } from 'node:crypto'
import { reserve, finish } from './quota.js'
const endpoint = 'https://api.groq.com/openai/v1/chat/completions'
export const defaultModel = 'openai/gpt-oss-20b'

export function resetMs(value, now) {
  if (!value) return 0
  if (/^\d+(?:\.\d+)?$/.test(value)) return Math.ceil(Number(value) * 1000)
  if (/^(?:[\d.]+(?:ms|s|m|h|d))+$/.test(value))
    return Math.ceil(
      [...value.matchAll(/([\d.]+)(ms|s|m|h|d)/g)].reduce(
        (sum, [, n, u]) =>
          sum +
          Number(n) * { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 }[u],
        0,
      ),
    )
  return Math.max(0, Date.parse(value) - now) || 0
}
export function createGroq({
  request = fetch,
  now = Date.now,
  env = process.env,
  warn = console.warn,
  ledger = { reserve, finish },
} = {}) {
  const pending = new Map(),
    cooldown = new Map()
  return function groq(prompt, data, task = 'moderation', options = {}) {
    const key = env.GROQ_API_KEY?.trim()
    const selected =
      task === 'commentary'
        ? env.GROQ_COMMENTARY_MODEL
        : ['ask', 'recap'].includes(task)
          ? env.GROQ_ASK_MODEL
          : null
    const model = selected?.trim() || env.GROQ_MODEL?.trim() || defaultModel
    if (!key || (options.active && !options.active()))
      return Promise.resolve(null)
    const messages = [
      { role: 'system', content: prompt },
      { role: 'user', content: JSON.stringify(data) },
    ]
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([model, task, messages]))
      .digest('hex')
    if (pending.has(fingerprint)) return pending.get(fingerprint)
    if (
      now() <
        Math.max(Number(env.GROQ_RETRY_AT_MS) || 0, cooldown.get(model) || 0) ||
      pending.size >= 6
    )
      return Promise.resolve(null)
    const job = run()
      .catch(() => {
        warn('Groq budget unavailable; local fallback')
        return null
      })
      .finally(() => pending.delete(fingerprint))
    pending.set(fingerprint, job)
    return job
    async function run() {
      const max = task === 'commentary' ? 768 : 256
      const tokens = Buffer.byteLength(JSON.stringify(messages)) + 256 + max
      const ticket = await ledger.reserve(
        model,
        task,
        fingerprint,
        tokens,
        now(),
      )
      if (!ticket) return null
      if (ticket.cached) return ticket.cached
      if (options.active && !options.active()) return null
      const headers = {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
      }
      const body = {
        model,
        messages,
        temperature: 0,
        max_completion_tokens: max,
      }
      if (model.startsWith('openai/gpt-oss-'))
        Object.assign(body, {
          reasoning_effort: 'low',
          include_reasoning: false,
        })
      if (model === 'qwen/qwen3.8-27b') body.reasoning_effort = 'none'
      let line = null,
        delay = 0,
        reason = ''
      const remaining = {}
      try {
        const response = await request(endpoint, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(6500),
          headers,
          body: JSON.stringify(body),
        })
        const get = (name) => response.headers.get(name)
        for (const name of ['requests', 'tokens']) {
          const value = get('x-ratelimit-remaining-' + name)
          const reset = resetMs(get('x-ratelimit-reset-' + name), now())
          if (value !== null && /^\d+$/.test(value)) {
            remaining[name] = {
              left: Number(value),
              until:
                now() + (reset || (name === 'requests' ? 86400000 : 60000)),
            }
            if (Number(value) === 0)
              delay = Math.max(delay, remaining[name].until - now())
          }
        }
        if (!response.ok) {
          reason = 'HTTP ' + response.status
          delay = Math.max(
            delay,
            resetMs(get('retry-after'), now()) ||
              ([400, 401, 403, 404, 429].includes(response.status)
                ? 60000
                : 4000),
          )
        } else {
          const choice = (await response.json()).choices?.[0]
          const text = choice?.message?.content
          if (typeof text === 'string' && choice.finish_reason !== 'length')
            line =
              text
                .trim()
                .replace(/^`{3}(?:json|text)?\s*([\s\S]*?)\s*`{3}$/i, '$1')
                .trim() || null
          if (!line) {
            reason = 'incomplete response'
            delay = Math.max(delay, 2000)
          }
        }
      } catch (error) {
        reason = error.name === 'TimeoutError' ? 'timeout' : 'request failed'
        delay = Math.max(delay, 4000)
      }
      const until = delay ? now() + delay : 0
      if (until) {
        cooldown.set(model, Math.max(until, cooldown.get(model) || 0))
        warn(
          'Groq ' +
            task +
            ' ' +
            (reason || 'quota exhausted') +
            '; cooldown ' +
            Math.ceil(delay / 1000) +
            's; remaining requests ' +
            (remaining.requests?.left ?? 'unknown') +
            ', tokens ' +
            (remaining.tokens?.left ?? 'unknown'),
        )
      }
      const result = line && options.valid?.(line) ? line : undefined
      await ledger.finish(model, ticket.id, { until, remaining, result })
      return line
    }
  }
}
export const groq = createGroq()
