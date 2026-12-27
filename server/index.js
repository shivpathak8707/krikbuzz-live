import './env.js'
import { vapid } from './push.js'
import mongoose from 'mongoose'
import { connect } from './db.js'
import { createApp } from './app.js'
const { MONGO_HOST, MONGO_APP_PASSWORD, MONGODB_URI, RENDER, LOCAL_ONLY } =
  process.env
if (RENDER === 'true' && !MONGO_HOST && !MONGODB_URI)
  throw Error('Missing MongoDB configuration')
if (RENDER === 'true' && !vapid())
  throw Error('Provide a valid stable VAPID pair and subject')
const privateDb = MONGO_HOST && LOCAL_ONLY !== 'true'
if (privateDb && (!/^[a-z0-9.-]+$/i.test(MONGO_HOST) || !MONGO_APP_PASSWORD))
  throw Error('Invalid private MongoDB configuration')
try {
  await connect(
    privateDb
      ? 'mongodb://' + MONGO_HOST + ':27017/krikbuzz'
      : MONGODB_URI || 'mongodb://127.0.0.1:27017/krikbuzz',
    privateDb
      ? {
          user: 'krikbuzz',
          pass: MONGO_APP_PASSWORD,
          authSource: 'krikbuzz',
          serverSelectionTimeoutMS: 60000,
        }
      : RENDER === 'true'
        ? { serverSelectionTimeoutMS: 30000, maxPoolSize: 10 }
        : {},
  )
} catch {
  console.error(
    'MongoDB startup failed. Verify hostname, IP access list, credentials and database readiness.',
  )
  process.exit(1)
}
const app = await createApp(process.env.JWT_SECRET)
const port = Number(process.env.PORT || 3000)
app.server.listen(
  port,
  process.env.LOCAL_ONLY === 'true' ? '127.0.0.1' : '0.0.0.0',
  () => console.log('Krikbuzz Live on port ' + port),
)
const timer = setInterval(
  () =>
    app.tick().catch((err) => {
      console.error(err)
      process.exit(1)
    }),
  2500,
)
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () => {
    clearInterval(timer)
    app.stop()
    app.server.close(async () => {
      await mongoose.disconnect()
      process.emit('dbDisconnected')
    })
  })
