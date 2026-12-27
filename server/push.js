import { createECDH } from 'node:crypto'
import * as webpush from 'web-push'
import { Subscription } from './db.js'

export function vapid(env = process.env) {
  const {
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    VAPID_SUBJECT: subject,
  } = env
  if (!publicKey || !privateKey || !subject) return null
  try {
    const pair = createECDH('prime256v1')
    pair.setPrivateKey(Buffer.from(privateKey, 'base64url'))
    if (pair.getPublicKey().toString('base64url') !== publicKey)
      throw Error('Mismatched VAPID keys')
    webpush.setVapidDetails(subject, publicKey, privateKey)
    return { subject, publicKey, privateKey }
  } catch {
    console.warn('Invalid VAPID configuration. Wicket alerts disabled.')
    return null
  }
}
function validEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048) return false
  try {
    const u = new URL(value)
    return (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.port &&
      /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)?push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(
        u.hostname,
      )
    )
  } catch {
    return false
  }
}
export function pushRoutes(api, auth, config) {
  api.get('/push/key', (req, res) =>
    res.json({ publicKey: config?.publicKey || null }),
  )
  api.post('/push', auth, async (req, res) => {
    const { endpoint, keys, enabled } = req.body || {}
    if (!validEndpoint(endpoint) || typeof enabled !== 'boolean')
      return res.status(400).json({ error: 'Invalid push endpoint' })
    if (!enabled) {
      await Subscription.deleteOne({ endpoint, user: req.user.id })
      return res.json({ enabled: false })
    }
    if (!config)
      return res.status(503).json({ error: 'Wicket alerts are not configured' })
    if (!/^[\w-]{87}$/.test(keys?.p256dh) || !/^[\w-]{22}$/.test(keys?.auth))
      return res.status(400).json({ error: 'Invalid push keys' })
    await Subscription.updateOne(
      { endpoint },
      {
        $set: {
          user: req.user.id,
          keys: { p256dh: keys.p256dh, auth: keys.auth },
        },
      },
      { upsert: true },
    )
    res.json({ enabled: true })
  })
}
export async function notifyWicket(
  ball,
  config,
  send = webpush.sendNotification.bind(webpush),
) {
  if (!config || ball.kind !== 'W') return
  const card = ball.state.cards[ball.innings - 1]
  const payload = JSON.stringify({
    seq: ball.seq,
    team: card.team,
    score: card.runs + '/' + card.wickets,
    batter: ball.batter,
  })
  const eligible = { lastSeq: { $lt: ball.seq } }
  for await (const sub of Subscription.find(eligible).lean().cursor()) {
    // Claim first. Replays and concurrent dispatch cannot resend this sequence.
    const claim = await Subscription.updateOne(
      { _id: sub._id, ...eligible },
      { $set: { lastSeq: ball.seq } },
    )
    if (!claim.modifiedCount) continue
    try {
      await send({ endpoint: sub.endpoint, keys: sub.keys }, payload, {
        vapidDetails: config,
        TTL: 120,
        timeout: 5000,
        topic: 'wicket-' + ball.seq,
      })
    } catch (e) {
      if ([404, 410].includes(e.statusCode))
        await Subscription.deleteOne({ _id: sub._id })
      else
        console.warn('Wicket push failed', Number(e.statusCode) || 'transport')
    }
  }
}
