import { retention } from './retention.js'
import { batchCommentary } from './batch.js'
import { notifyWicket } from './push.js'
import { WebSocketServer } from 'ws'
import { Ball, Prediction } from './db.js'
import { delivery, buckets, points } from './game.js'
import { commentary } from './ai.js'
export function cursor(value = '0') {
  return typeof value === 'string' &&
    /^\d+$/.test(value) &&
    Number.isSafeInteger(+value)
    ? +value
    : -1
}
export async function feed(server, provider, config) {
  const history = retention()
  let last = await Ball.findOne().sort({ seq: -1 }).lean()
  const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 })
  function send(ws, data) {
    if (ws.readyState !== 1) return
    if (ws.bufferedAmount > 2e6) return ws.terminate()
    ws.send(data)
  }
  function emit(event) {
    const data = JSON.stringify(event)
    for (const ws of sockets.clients) {
      if (ws.queue) {
        if (ws.queue.length > 500) ws.terminate()
        else ws.queue.push(data)
      } else send(ws, data)
    }
  }
  sockets.on('connection', async (ws, req) => {
    ws.on('error', () => ws.terminate())
    const q = new URLSearchParams(req.url.split('?')[1])
    let seq = cursor(q.get('since') ?? '0')
    const high = last?.seq ?? 0
    if (q.get('matchId') !== 'demo' || seq < 0 || seq > high)
      return ws.close(1008)
    viewers.add(ws)
    if (viewers.size === 1) startViewing()
    ws.once('close', () => {
      viewers.delete(ws)
      if (!viewers.size) stopViewing()
    })
    ws.alive = true
    ws.on('pong', () => (ws.alive = true))
    const release = history.protect(seq)
    ws.queue = []
    try {
      while (seq < high && ws.readyState === 1) {
        const batch = await Ball.find({ seq: { $gt: seq, $lte: high } })
          .sort({ seq: 1 })
          .limit(100)
          .lean()
        if (!batch.length) throw Error('Missing replay')
        for (const ball of batch) {
          send(ws, JSON.stringify({ type: 'ball', ...ball }))
          seq = ball.seq
        }
        while (ws.bufferedAmount > 500000 && ws.readyState === 1)
          await new Promise((r) => setTimeout(r, 10))
      }
      for (const data of ws.queue) send(ws, data)
      ws.queue = null
    } catch {
      ws.terminate()
    } finally {
      release()
    }
  })
  const pulse = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.alive) ws.terminate()
      else {
        ws.alive = false
        ws.ping()
      }
    }
  }, 20000)
  server.on('close', () => clearInterval(pulse))
  let tail = Promise.resolve()
  function serialize(fn) {
    const job = tail.then(fn)
    tail = job.catch(() => {})
    return job
  }
  async function settle({ round, innings, over, state }) {
    const runs = state.cards[innings - 1].totals[over - 1]
    await Prediction.bulkWrite(
      buckets.map((bucket) => ({
        updateMany: {
          filter: { round, innings, over, bucket, points: null },
          update: { $set: { points: points(bucket, runs) } },
        },
      })),
    )
    emit({ type: 'leaderboard' })
  }

  const viewers = new Set()
  const active = () =>
    [...viewers].some((ws) => ws.readyState === 1 && ws.alive)
  const batch = batchCommentary(provider, { active })
  const queued = new Set()
  let warmTimer,
    session = 0
  function startViewing() {
    const current = ++session
    // Debounce probes and reconnect storms. Include recent unenhanced deliveries.
    warmTimer = setTimeout(async () => {
      if (!active() || session !== current) return
      try {
        const recent = await Ball.find({
          seq: { $gt: last.seq - 3 },
          source: { $ne: 'Groq' },
        })
          .sort({ seq: 1 })
          .lean()
        if (!active() || session !== current) return
        for (const ball of recent) enhance(ball)
        batch.flush()
      } catch {
        console.warn('Viewer warmup unavailable')
      }
    }, 1200)
  }
  function stopViewing() {
    session++
    clearTimeout(warmTimer)
    batch.cancel()
  }
  function enhance(ball) {
    if (!active() || queued.has(ball.seq) || ball.source === 'Groq') return
    queued.add(ball.seq)
    annotate(ball, batch)
      .catch(() => console.warn('Commentary upgrade unavailable'))
      .finally(() => queued.delete(ball.seq))
  }
  async function annotate(ball, model) {
    const result = await commentary(ball, model || (async () => null))
    if (model && result.source !== 'Groq') return
    const updated = await Ball.updateOne(
      { seq: ball.seq, source: { $ne: 'Groq' } },
      { $set: result },
    )
    if (updated.modifiedCount)
      emit({ type: 'commentary', seq: ball.seq, ...result })
  }
  // Repair interrupted commentary jobs independently from live delivery.
  async function repair() {
    if (!last) return
    const high = last.seq
    for await (const ball of Ball.find({
      seq: { $lte: high },
      line: { $exists: false },
    })
      .sort({ seq: -1 })
      .lean()
      .cursor())
      await annotate(ball)
  }
  history.schedule(last)
  repair().catch(console.error)
  let pushQueue = Promise.resolve()
  let pending = last?.closed ? last : null
  async function tick() {
    return serialize(async () => {
      if (pending) {
        await settle(pending)
        pending = null
      }
      const candidate = delivery(last)
      try {
        last = (await Ball.create(candidate)).toObject()
      } catch (error) {
        // A draining revision can win the insert during a rolling deployment.
        // Follow its committed sequence without producing a second delivery.
        if (error.code !== 11000) throw error
        const missed = await Ball.find({ seq: { $gte: candidate.seq } })
          .sort({ seq: 1 })
          .lean()
        if (!missed.length) throw error
        for (const ball of missed) {
          last = ball
          emit({ type: 'ball', ...ball })
          if (ball.closed) await settle(ball)
        }
        return last
      }
      emit({ type: 'ball', ...last })
      if (config && last.kind === 'W') {
        const wicket = last
        pushQueue = pushQueue
          .then(() => notifyWicket(wicket, config))
          .catch(() => console.warn('Push dispatch failed'))
      }
      annotate(last).catch(() => console.warn('Local commentary write failed'))
      enhance(last)
      if (last.seq % 120 === 0 || last.state.result) history.schedule(last)
      if (last.closed) {
        pending = last
        await settle(last)
        pending = null
      }
      return last
    })
  }
  return {
    tick,
    serialize,
    emit,
    current: () => last,
    protectHistory: history.protect,
    stop() {
      stopViewing()
      clearInterval(pulse)
      for (const ws of sockets.clients) ws.terminate()
      sockets.close()
    },
  }
}
