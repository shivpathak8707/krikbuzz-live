import { chromium } from 'playwright-core'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import { resolve } from 'node:path'
import mongoose from 'mongoose'
import { generateVAPIDKeys } from 'web-push'
import { connect, Subscription } from './server/db.js'
import { createApp } from './server/app.js'
import assert from 'node:assert/strict'
const db = await MongoMemoryServer.create({
  binary: { version: '7.0.24', downloadDir: resolve('.cache') },
})
await connect(db.getUri())
const keys = generateVAPIDKeys()
Object.assign(process.env, {
  VAPID_PUBLIC_KEY: keys.publicKey,
  VAPID_PRIVATE_KEY: keys.privateKey,
  VAPID_SUBJECT: 'mailto:test@example.org',
})
const app = await createApp('t'.repeat(32), async () => null)
app.server.listen(0, '127.0.0.1')
let browser
try {
  for (let i = 0; i < 38; i++) await app.tick()
  browser = await chromium.launchPersistentContext('', {
    channel: 'msedge',
    headless: true,
  })
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        this.onresult({ results: [[{ transcript: 'Who is the top scorer?' }]] })
        this.onend()
      }
      abort() {}
    }
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        cancel() {},
        speak(item) {
          window.lastAnswer = item.text
          item.onend()
        },
      },
    })
  })
  await page.goto('http://127.0.0.1:' + app.server.address().port)
  await page.getByText('Connected', { exact: false }).waitFor()
  for (const width of [1280, 375, 320]) {
    await page.setViewportSize({ width, height: 930 })
    await page.screenshot({ path: '.cache/screen' + width + '.png' })
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    )
  }
  await page.getByText('Sign in', { exact: true }).click()
  await page.getByText('New fan?', { exact: false }).click()
  await page.getByPlaceholder('Display name').fill('Tester')
  await page.getByPlaceholder('Email').fill('tester@example.org')
  await page.getByPlaceholder('Password').fill('long-password')
  await page.getByText('Create account', { exact: true }).click()
  await page.getByText('Tester', { exact: true }).waitFor()
  await page.getByText('6-10', { exact: true }).click()
  await page.getByText('Lock prediction', { exact: true }).click()
  await page.getByText('Prediction locked', { exact: true }).waitFor()
  await page.getByPlaceholder('Write a message').fill('Go India')
  await page.getByLabel('Send', { exact: true }).click()
  await page.getByText('Go India').waitFor()
  await page.getByText('Ask the Match', { exact: true }).click()
  await page.getByText('What is the run rate?').click()
  await page.getByText('runs per over.').waitFor()
  await app.tick()
  await page.getByLabel('Ask by voice').click()
  await page.getByText('Who is the top scorer?', { exact: true }).waitFor()
  await page.getByText('Listen', { exact: true }).last().click()
  assert.ok(
    await page.evaluate(
      () =>
        window.lastAnswer.includes('runs') ||
        window.lastAnswer.includes('scored'),
    ),
  )
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)

  // Simulate permission and push-service registration without contacting a push gateway.
  await page.evaluate(() => {
    Object.defineProperty(Notification, 'permission', { value: 'granted' })
    Notification.requestPermission = async () => 'granted'
    PushManager.prototype.getSubscription = async () => window.testPush || null
    PushManager.prototype.subscribe = async function (options) {
      if (!options.userVisibleOnly || !options.applicationServerKey)
        throw Error('Missing VAPID')
      const endpoint = 'https://fcm.googleapis.com/fcm/send/test-browser'
      const key = options.applicationServerKey
        .replaceAll('-', '+')
        .replaceAll('_', '/')
      return (window.testPush = {
        options: {
          applicationServerKey: Uint8Array.from(atob(key), (c) =>
            c.charCodeAt(0),
          ).buffer,
        },
        endpoint,
        toJSON: () => ({
          endpoint,
          keys: { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) },
        }),
        unsubscribe: async () => {
          window.testPush = null
          return true
        },
      })
    }
  })
  const alertsButton = page.getByRole('button', {
    name: 'Wicket alerts',
    exact: true,
  })
  await alertsButton.click()
  const disable = page.getByRole('button', { name: 'Turn off wicket alerts' })
  await disable.waitFor()
  assert.equal(await Subscription.countDocuments(), 1)
  // Simulate a browser retaining its opt-in while the server record is absent.
  await Subscription.deleteOne({})
  const sync = page.waitForResponse(
    (r) => r.url().endsWith('/push') && r.request().method() === 'POST',
  )
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  assert.equal((await sync).status(), 200)
  assert.equal(await Subscription.countDocuments(), 1)
  await page.evaluate(() => {
    window.testPush.options.applicationServerKey = new ArrayBuffer(65)
    window.dispatchEvent(new Event('online'))
  })
  await alertsButton.waitFor()
  await alertsButton.click()
  await disable.waitFor()
  await disable.click()
  await page.waitForFunction(() =>
    document.querySelector('.devices [aria-pressed=false]:enabled'),
  )
  assert.equal(await Subscription.countDocuments(), 0)
  console.log('Simulated browser opt-in and opt-out passed')
  const cdp = await page.context().newCDPSession(page)
  const { installabilityErrors } = await cdp.send(
    'Page.getInstallabilityErrors',
  )
  assert.deepEqual(installabilityErrors, [])
  await cdp.detach()
  const worker = page.context().serviceWorkers()[0]
  const alerts = await worker.evaluate(async () => {
    const alerts = []
    self.registration.showNotification = async (title, options) =>
      alerts.push([title, options.body])
    const simulate = () => {
      const event = new Event('push')
      event.data = {
        json: () => ({
          seq: 42,
          team: 'India',
          score: '50/2',
          batter: 'A. Sharma',
        }),
      }
      let work
      event.waitUntil = (p) => (work = p)
      self.dispatchEvent(event)
      return work
    }
    await Promise.all([simulate(), simulate()])
    return alerts
  })
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0][0], 'Wicket! India 50/2')
  assert.match(alerts[0][1], /A. Sharma is out/)
  console.log('Installability and duplicate service worker push checks passed')
  const seq = app.current().seq
  await page.waitForSelector('[data-seq="' + seq + '"]')
  await page.waitForFunction(
    (n) =>
      JSON.parse(localStorage.getItem('krikbuzz-demo-score')).at(-1).seq === n,
    seq,
  )
  await page.context().setOffline(true)
  await page.reload()
  console.log(
    'Offline reload diagnostics',
    await page.evaluate(() => [
      navigator.onLine,
      !!navigator.serviceWorker.controller,
      document.querySelector('[role=status]')?.textContent,
    ]),
    errors,
  )
  await page
    .getByRole('status')
    .getByText('Offline')
    .or(page.locator('[role=status]', { hasText: 'Offline' }))
    .first()
    .waitFor()
  await page.getByText('Last updated', { exact: false }).waitFor()
  await page.waitForSelector('[data-seq="' + seq + '"]')
  await app.tick()
  await app.tick()
  await page.context().setOffline(false)
  await page.waitForSelector('[data-seq="' + (seq + 2) + '"]')
  await page.waitForFunction(
    (n) =>
      JSON.parse(localStorage.getItem('krikbuzz-demo-score'))
        .slice(-3)
        .every((b, i) => b.seq === n + i),
    seq,
  )
  assert.deepEqual(errors, [])
  console.log('Edge smoke passed')
} finally {
  await browser?.close()
  app.stop()
  app.server.close()
  await mongoose.disconnect()
  await db.stop()
}
