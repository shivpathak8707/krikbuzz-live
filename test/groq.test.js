import test from 'node:test'
import assert from 'node:assert/strict'
import { createGroq, defaultModel } from '../server/groq.js'
import { commentary, moderate, highlights } from '../server/ai.js'
import { delivery } from '../server/game.js'
test('Groq honors retry-after, recovers, and never logs request secrets', async () => {
  let calls = 0,
    time = 0
  const warnings = []
  const call = createGroq({
    ledger: { reserve: async () => ({ id: 1 }), finish: async () => {} },
    env: { GROQ_API_KEY: 'mock-secret' },
    now: () => time,
    warn: (s) => warnings.push(s),
    request: async (_, options) => {
      calls++
      const body = JSON.parse(options.body)
      assert.equal(body.model, defaultModel)
      assert.equal(body.include_reasoning, false)
      if (calls === 1)
        return new Response(null, {
          status: 429,
          headers: { 'Retry-After': '12' },
        })
      if (calls === 2) throw new DOMException('mock-secret', 'TimeoutError')
      return Response.json({ choices: [{ message: { content: ' SAFE. ' } }] })
    },
  })
  assert.equal(await call('test', {}), null)
  time = 11999
  assert.equal(await call('test', {}), null)
  assert.equal(calls, 1)
  time++
  assert.equal(await call('test', {}), null)
  time += 10000
  assert.equal(await moderate('nice game', call), true)
  assert.equal(calls, 3)
  assert.equal(warnings.length, 2)
  assert.ok(!warnings.join('').includes('mock-secret'))
})
test('grounded line validation, formatted moderation and recap output', async () => {
  const b = delivery(null, 4)
  const line = 'Four! D. Brown to A. Sharma — India 4/0.'
  assert.equal((await commentary(b, async () => line)).source, 'Groq')
  assert.equal(
    (await commentary(b, async () => line + ' World record!')).source,
    'Rule-based',
  )
  assert.equal(
    (await commentary(b, async () => line.replace('4/0', '41/0'))).source,
    'Rule-based',
  )
  assert.equal(await moderate('sample', async () => '**Block**'), false)
  assert.equal(
    (await highlights(b.state.cards[0], async () => '[2, 1, 0]')).source,
    'Groq selection',
  )
})
