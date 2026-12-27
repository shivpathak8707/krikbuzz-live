import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { createServer } from 'node:http'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { User, Ball, Chat, Prediction } from './db.js'
import { pushRoutes, vapid } from './push.js'
import { feed, cursor } from './feed.js'
import { next, buckets } from './game.js'
import { groundedAnswer, moderate, groq, highlights } from './ai.js'

function check(ok, status, message) {
  if (!ok) throw Object.assign(Error(message), { status })
}
function field(v, max) {
  check(
    typeof v === 'string' && v.trim() && v.length <= max,
    400,
    'Invalid or missing field',
  )
  return v.trim()
}
export async function createApp(secret, provider = groq) {
  check(secret?.length >= 32, 500, 'Set JWT_SECRET to at least 32 characters')
  const app = express(),
    server = createServer(app)
  const config = vapid()
  const live = await feed(server, provider, config)
  if (!live.current()) await live.tick()
  if (process.env.TRUST_PROXY_HOPS)
    app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS))
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { 'upgrade-insecure-requests': null },
      },
    }),
    express.json({ limit: '8kb' }),
  )
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }))
  app.use(
    '/api/auth',
    rateLimit({
      windowMs: 60000,
      limit: 30,
      message: { error: 'Too many attempts' },
    }),
  )
  for (const action of ['signup', 'login'])
    app.post('/api/auth/' + action, async (req, res) => {
      const data = req.body ?? {},
        email = field(data.email, 254).toLowerCase(),
        password = data.password
      check(
        /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) &&
          typeof password === 'string' &&
          password.length >= 8 &&
          Buffer.byteLength(password) <= 72,
        400,
        'Enter a valid email and password of 8–72 bytes (minimum 8 characters)',
      )
      let user
      if (action === 'signup') {
        const name = field(data.name, 32)
        user = await User.create({
          email,
          name,
          hash: await bcrypt.hash(password, 12),
        })
      } else {
        user = await User.findOne({ email })
        check(
          user && (await bcrypt.compare(password, user.hash)),
          401,
          'Invalid credentials',
        )
      }
      res.json({
        token: jwt.sign({ sub: user.id }, secret, { expiresIn: '12h' }),
        user: { id: user.id, email, name: user.name, role: user.role },
      })
    })
  async function auth(req, res, nextFn) {
    let id
    try {
      id = jwt.verify(
        /^Bearer (\S+)$/.exec(req.headers.authorization)?.[1],
        secret,
        { algorithms: ['HS256'] },
      ).sub
    } catch {}
    req.user = id && (await User.findById(id))
    check(req.user, 401, 'Please sign in again')
    nextFn()
  }
  app.get('/api/matches', (req, res) =>
    res.json([
      {
        id: 'demo',
        name: 'India vs Australia',
        simulated: true,
        ...live.current().state,
        seq: live.current().seq,
        next: next(live.current().state),
      },
    ]),
  )
  const api = express.Router()
  app.use('/api/matches/demo', api)
  api.get('/balls', async (req, res) => {
    const since = cursor(req.query.since)
    check(since >= 0, 400, 'Invalid cursor')
    const high = live.current().seq
    res.type('json')
    async function* history() {
      yield '{"balls":['
      let first = true
      for await (const ball of Ball.find({ seq: { $gt: since, $lte: high } })
        .sort({ seq: 1 })
        .lean()
        .cursor()) {
        if (res.destroyed) return
        yield (first ? '' : ',') + JSON.stringify(ball)
        first = false
      }
      yield ']}'
    }
    const release = live.protectHistory(since)
    try {
      await pipeline(Readable.from(history()), res)
    } finally {
      release()
    }
  })
  api.get('/leaderboard', async (req, res) => {
    const leaderboard = await Prediction.aggregate([
      { $match: { points: { $ne: null } } },
      {
        $group: {
          _id: '$user',
          name: { $first: '$name' },
          points: { $sum: '$points' },
        },
      },
      { $sort: { points: -1, _id: 1 } },
      { $limit: 50 },
    ])
    res.json({ leaderboard })
  })
  api.get('/chat', async (req, res) =>
    res.json({
      messages: (
        await Chat.find({ match: 'demo' }).sort({ _id: -1 }).limit(50)
      ).reverse(),
    }),
  )
  let recap
  api.get('/highlights', async (req, res) => {
    const s = live.current().state
    const c = s.cards[s.innings - 1]
    const card = c.done ? c : s.cards[0].done ? s.cards[0] : null
    if (!card) return res.json({ lines: [] })
    const key = s.round + card.team
    if (recap?.key !== key) recap = { key, value: highlights(card, provider) }
    res.json(await recap.value)
  })
  pushRoutes(api, auth, config)
  api.use(auth)
  api.post('/predictions', async (req, res) => {
    const { round, innings, over, bucket } = req.body ?? {}
    check(
      buckets.includes(bucket) &&
        [1, 2].includes(innings) &&
        Number.isInteger(over) &&
        over >= 1 &&
        over <= 20,
      400,
      'Invalid prediction',
    )
    const prediction = await live.serialize(() => {
      const target = next(live.current().state)
      check(
        target &&
          target.innings === innings &&
          target.over === over &&
          (round === undefined || round === target.round),
        409,
        'Over locked',
      )
      return Prediction.create({
        ...target,
        bucket,
        user: req.user.id,
        name: req.user.name,
      })
    })
    res.json({ prediction })
  })
  api.get('/predictions', async (req, res) =>
    res.json({
      predictions: await Prediction.find({ user: req.user.id })
        .sort({ _id: -1 })
        .limit(5),
    }),
  )
  const attempts = new Map()
  const cleanup = setInterval(() => {
    for (const [id, list] of attempts)
      if (list.at(-1) <= Date.now() - 10000) attempts.delete(id)
  }, 30000)
  cleanup.unref()
  server.on('close', () => clearInterval(cleanup))
  api.post('/chat', async (req, res) => {
    const text = field(req.body?.text, 280),
      { id, name } = req.user
    const recent = (attempts.get(id) || []).filter(
      (t) => t > Date.now() - 10000,
    )
    check(recent.length < 5, 429, 'Wait a few seconds before posting again')
    attempts.set(id, [...recent, Date.now()])
    check(await moderate(text, provider), 422, 'Message blocked by moderation')
    const message = await Chat.create({ match: 'demo', user: id, name, text })
    live.emit({ type: 'chat', message })
    res.json({ message })
  })
  api.post('/ask', async (req, res) =>
    res.json({
      answer: await groundedAnswer(
        live.current().state,
        field(req.body?.question, 240),
        provider,
      ),
    }),
  )
  api.post('/simulate', async (req, res) => {
    check(req.user.role === 'admin', 403, 'Admins only')
    res.json({ ball: await live.tick() })
  })
  app.use('/api', (req, res) =>
    res.status(404).json({ error: 'Unknown match or route' }),
  )
  app.use(express.static('dist'))
  app.use((err, req, res, nextFn) => {
    if (res.headersSent) return nextFn(err)
    const status = err.code === 11000 ? 409 : err.status || 500
    if (status === 500) console.error(err)
    res.status(status).json({
      error:
        status === 409 && err.code === 11000
          ? 'Already registered or predicted'
          : status >= 500
            ? 'Server error'
            : err.message,
    })
  })
  return { server, ...live }
}
