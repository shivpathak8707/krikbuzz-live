import test from 'node:test'
import assert from 'node:assert/strict'
import { batchCommentary } from '../server/batch.js'
import { delivery } from '../server/game.js'
import { commentary } from '../server/ai.js'
import { notifyWicket } from '../server/push.js'
import { createApp } from '../server/app.js'
import { connect, Subscription } from '../server/db.js'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import { resolve } from 'node:path'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import * as webpush from 'web-push'

test('batch uses a single call for four jobs, validates each and flushes partial groups', async () => {
  let calls = 0
  const model = batchCommentary(
    async (_, rows) => {
      calls++
      return JSON.stringify(
        rows.map((row, i) => (i === 2 ? 'Fake score' : row.join(' - '))),
      )
    },
    { size: 4, wait: 25 },
  )
  const results = await Promise.all(
    [1, 2, 'W', 4].map((kind) => commentary(delivery(null, kind), model)),
  )
  assert.equal(calls, 1)
  assert.deepEqual(
    results.map((r) => r.source),
    ['Groq', 'Groq', 'Rule-based', 'Groq'],
  )
  assert.equal((await commentary(delivery(null, 6), model)).source, 'Groq')
  assert.equal(calls, 2)
})

test('authenticated subscription, encrypted VAPID request, deduplication and cleanup', async (t) => {
  const db = await MongoMemoryServer.create({
    binary: { version: '7.0.24', downloadDir: resolve('.cache') },
  })
  let app
  t.after(async () => {
    app?.stop()
    app?.server.close()
    await mongoose.disconnect()
    await db.stop()
  })
  await connect(db.getUri())
  const config = {
    ...webpush.generateVAPIDKeys(),
    subject: 'mailto:tester@example.org',
  }
  Object.assign(process.env, {
    VAPID_PUBLIC_KEY: config.publicKey,
    VAPID_PRIVATE_KEY: config.privateKey,
    VAPID_SUBJECT: config.subject,
  })
  app = await createApp(randomBytes(32).toString('hex'), async () => null)
  app.server.listen(0, '127.0.0.1')
  await once(app.server, 'listening')
  const base = 'http://127.0.0.1:' + app.server.address().port + '/api/'
  let token
  const send = (path, body) =>
    fetch(base + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify(body),
    })
  const path = 'matches/demo/push'
  const sub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/test',
    keys: {
      p256dh: webpush.generateVAPIDKeys().publicKey,
      auth: randomBytes(16).toString('base64url'),
    },
    enabled: true,
  }
  assert.equal((await send(path, sub)).status, 401)
  token = (
    await (
      await send('auth/signup', {
        name: 'Tester',
        email: 'tester@example.org',
        password: 'long-password',
      })
    ).json()
  ).token
  assert.ok(token)
  assert.equal(
    (await send(path, { ...sub, endpoint: 'https://127.0.0.1' })).status,
    400,
  )
  assert.deepEqual(await (await fetch(base + path + '/key')).json(), {
    publicKey: config.publicKey,
  })
  for (let i = 0; i < 2; i++) assert.equal((await send(path, sub)).status, 200)
  assert.equal(await Subscription.countDocuments(), 1)
  const ball = delivery(delivery(null, 4), 'W')
  const sent = []
  async function transport(record, payload, options) {
    const req = webpush.generateRequestDetails(record, payload, options)
    sent.push({
      signed: !!req.headers.Authorization,
      encrypted: !req.body.includes('Sharma'),
      ...JSON.parse(payload),
    })
  }
  await Promise.all([
    notifyWicket(ball, config, transport),
    notifyWicket(ball, config, transport),
  ])
  await notifyWicket(delivery(ball, 6), config, transport)
  assert.deepEqual(sent, [
    {
      seq: 2,
      batter: 'A. Sharma',
      score: '4/1',
      team: 'India',
      signed: true,
      encrypted: true,
    },
  ])
  await send(path, { ...sub, enabled: false })
  assert.equal(await Subscription.countDocuments(), 0)
  await send(path, sub)
  await notifyWicket(delivery(ball, 'W'), config, async () => {
    throw { statusCode: 410 }
  })
  assert.equal(await Subscription.countDocuments(), 0)
})
