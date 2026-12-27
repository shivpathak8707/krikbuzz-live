import * as webpush from 'web-push'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
export async function localVapid(dir) {
  if (process.env.VAPID_PRIVATE_KEY || process.env.VAPID_PUBLIC_KEY) return
  const path = resolve(dir, 'vapid.json')
  try {
    await writeFile(path, JSON.stringify(webpush.generateVAPIDKeys()), {
      flag: 'wx',
      mode: 0o600,
    })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
  const { publicKey, privateKey } = JSON.parse(await readFile(path, 'utf8'))
  process.env.VAPID_PUBLIC_KEY = publicKey
  process.env.VAPID_PRIVATE_KEY = privateKey
  process.env.VAPID_SUBJECT ||= 'mailto:admin@example.invalid'
}
