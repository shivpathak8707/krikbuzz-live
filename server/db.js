import mongoose from 'mongoose'
const { Schema } = mongoose
function model(name, fields, index) {
  const schema = new Schema(fields, { timestamps: true, versionKey: false })
  if (index) schema.index(index, { unique: true })
  return mongoose.model(name, schema)
}
export const User = model('User', {
  email: { type: String, unique: true },
  name: String,
  hash: String,
  role: { type: String, enum: ['admin', 'fan'], default: 'fan' },
})
export const Ball = model('Ball', {
  seq: { type: Number, unique: true },
  round: Number,
  innings: Number,
  over: Number,
  number: String,
  kind: Schema.Types.Mixed,
  legal: Boolean,
  runs: Number,
  batter: String,
  bowler: String,
  state: Object,
  closed: Boolean,
  line: String,
  source: String,
})
export const Chat = model('Chat', {
  match: String,
  user: String,
  name: String,
  text: String,
})

export const Prediction = model(
  'Prediction',
  {
    user: String,
    name: String,
    round: Number,
    innings: Number,
    over: Number,
    bucket: String,
    points: { type: Number, default: null },
  },
  { round: 1, innings: 1, over: 1, user: 1 },
)
export const Subscription = model('Subscription', {
  endpoint: { type: String, unique: true },
  user: String,
  keys: { p256dh: String, auth: String },
  lastSeq: { type: Number, default: 0 },
})
export async function connect(uri, options = {}) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, ...options })
  await Promise.all(
    [User, Ball, Prediction, Chat, Subscription].map((m) => m.init()),
  )
}
