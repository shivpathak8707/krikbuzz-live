// Local development only. Production uses a separately managed MongoDB.
import './server/env.js'
import { localVapid } from './server/local-vapid.js'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
const dir = resolve('.local')
await mkdir(dir, { recursive: true })
await localVapid(dir)
if (!process.env.JWT_SECRET) {
  const path = resolve(dir, 'jwt')
  try {
    await writeFile(path, randomBytes(48).toString('hex'), {
      flag: 'wx',
      mode: 0o600,
    })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  process.env.JWT_SECRET = await readFile(path, 'utf8')
}
const dbPath = resolve(dir, 'mongo')
await mkdir(dbPath, { recursive: true })
const db = await MongoMemoryServer.create({
  binary: { version: '7.0.24', downloadDir: resolve('.cache') },
  instance: { dbPath, storageEngine: 'wiredTiger', ip: '127.0.0.1' },
  auth: { enable: false },
})
process.env.MONGODB_URI = db.getUri('krikbuzz')
process.env.LOCAL_ONLY = 'true'
process.once('dbDisconnected', () => db.stop({ doCleanup: false }))
await import('./server/index.js')
