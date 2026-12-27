import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import WebSocket from 'ws'
import { retention } from '../server/retention.js'
import { Ball, Chat, Prediction, User, connect } from '../server/db.js'
import { delivery } from '../server/game.js'
import { createApp } from '../server/app.js'

test(
  'complete-round cleanup preserves readers, active state, leaderboard and restart replay',
  { timeout: 60000 },
  async (t) => {
    assert.throws(() => retention('-1'))
    assert.throws(() => retention('239'))
    assert.throws(() => retention('36001'))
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
    const docs = []
    let b
    for (let i = 0; i < 265; i++) {
      b = delivery(b, 'W')
      docs.push({ ...b, line: 'Fixture' })
    }
    await Ball.insertMany(docs)
    const user = await User.create({ email: 'fan@example.org', name: 'Tester' })
    await Chat.create({ match: 'demo', user: user.id, text: 'Hello' })
    await Prediction.create({
      round: 1,
      innings: 1,
      over: 1,
      user: user.id,
      name: user.name,
      bucket: '0-5',
      points: 10,
    })
    const history = retention('240')
    assert.equal(await retention('0').prune(b), 0)
    const release = history.protect(3)
    assert.equal(await history.prune(b), 0)
    release()
    assert.equal(await history.prune(b), 20)
    assert.equal(await history.prune(b), 0)
    assert.equal(await Ball.countDocuments({ round: b.round }), 5)
    assert.equal(await User.countDocuments(), 1)
    assert.equal(await Chat.countDocuments(), 1)
    process.env.BALL_RETENTION_COUNT = '240'
    const boot = async () => {
      app = await createApp('X'.repeat(40), async () => null)
      app.server.listen(0, '127.0.0.1')
      await once(app.server, 'listening')
      return 'http://127.0.0.1:' + app.server.address().port
    }
    const base = await boot()
    const get = async (path) =>
      (await fetch(base + '/api/matches/demo/' + path)).json()
    assert.equal((await get('leaderboard')).leaderboard[0].points, 10)
    const { balls } = await get('balls?since=0')
    assert.deepEqual(
      balls.map((x) => x.seq),
      docs.slice(20).map((x) => x.seq),
    )
    await app.tick()
    app.stop()
    await new Promise((r) => app.server.close(r))
    const after = await boot()
    assert.equal(app.current().seq, 266)
    const ws = new WebSocket(
      after.replace('http', 'ws') + '/ws?matchId=demo&since=262',
    )
    const seen = []
    const done = new Promise((resolve) =>
      ws.on('message', (raw) => {
        const event = JSON.parse(raw)
        if (event.type === 'ball') seen.push(event.seq)
        if (event.type === 'commentary' && event.seq === 267) resolve()
      }),
    )
    await once(ws, 'open')
    await app.tick()
    await done
    assert.deepEqual(seen, [263, 264, 265, 266, 267])
  },
)
