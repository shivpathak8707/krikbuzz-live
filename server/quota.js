import mongoose from 'mongoose'

const day = 86400000
const minute = 60000
// Conservative rolling windows. Keep unspent question and recap slots available
// even when several workloads share the legacy model.
export function permits(events, now, task, tokens) {
  for (const [duration, requests, capacity, ask, recap] of [
    [day, 90, 180000, 15, 10],
    [minute, 8, 7000, 1, 1],
  ]) {
    const recent = events.filter((x) => x.at > now - duration)
    const reserve = (kind, n) =>
      task === kind
        ? 0
        : Math.max(0, n - recent.filter((x) => x.task === kind).length)
    const slots = reserve('ask', ask) + reserve('recap', recap)
    if (
      recent.length + slots >= requests ||
      recent.reduce((sum, x) => sum + x.tokens, 0) + tokens + slots * 1000 >
        capacity
    )
      return false
  }
  return true
}

// Optimistic compare-and-swap works on a standalone local MongoDB as well as Atlas.
// Never refund ambiguous failures, including a process exit after reserving.
export async function reserve(model, task, key, tokens, now) {
  const collection = mongoose.connection.collection('groq_budgets')
  for (let i = 0; i < 8; i++) {
    const state = await collection.findOne({ _id: model })
    const events = (state?.events || []).filter((x) => x.at > now - day)
    const prior = events.findLast((x) => x.key === key)
    if (prior?.result) return { cached: prior.result }
    if (prior && prior.at > now - 15000) return null
    if (state?.until > now || !permits(events, now, task, tokens)) return null
    const remaining = {}
    for (const [name, cost, margin] of [
      ['requests', 1, 10],
      ['tokens', tokens, 1000],
    ]) {
      const bucket = state?.remaining?.[name]
      if (bucket?.until > now) {
        if (bucket.left < cost + margin) return null
        remaining[name] = { ...bucket, left: bucket.left - cost }
      }
    }
    const id = (state?.rev || 0) + 1
    events.push({ at: now, task, tokens, key, id })
    try {
      const result = await collection.updateOne(
        { _id: model, rev: state?.rev ?? 0 },
        { $set: { events, remaining }, $inc: { rev: 1 } },
        { upsert: !state },
      )
      if (result.modifiedCount || result.upsertedCount) return { id }
    } catch (error) {
      if (error.code !== 11000) throw error
    }
  }
  return null
}

export async function finish(model, id, { until = 0, remaining = {}, result }) {
  const collection = mongoose.connection.collection('groq_budgets')
  const update = { $inc: { rev: 1 }, $max: { until } }
  if (result) update.$set = { 'events.$.result': result }
  // Concurrent replies must never increase a remaining allowance.
  for (const [name, bucket] of Object.entries(remaining)) {
    update.$min ??= {}
    update.$min['remaining.' + name + '.left'] = bucket.left
    update.$max['remaining.' + name + '.until'] = bucket.until
  }
  await collection.updateOne({ _id: model, 'events.id': id }, update)
}
