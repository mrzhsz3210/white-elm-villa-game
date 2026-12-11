import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

const url = process.env.WHITE_ELM_WEB ?? 'http://127.0.0.1:4182'
const browser = await chromium.launch({ channel: process.env.WHITE_ELM_BROWSER, headless: true })
const faults = []

async function instrument(page) {
  page.on('pageerror', error => faults.push(error.message))
  await page.addInitScript(() => {
    window.whiteElmAudioTest = { played: [], decoded: [] }
    const nativeDecode = AudioContext.prototype.decodeAudioData
    AudioContext.prototype.decodeAudioData = function (...args) {
      return nativeDecode.apply(this, args).then(buffer => {
        window.whiteElmAudioTest.decoded.push(buffer.duration)
        return buffer
      })
    }
    const nativeStart = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const result = nativeStart.apply(this, args)
      window.whiteElmAudioTest.played.push({ duration: this.buffer?.duration, state: this.context.state })
      return result
    }
  })
}

const countClip = (page, length) => page.evaluate(
  duration => window.whiteElmAudioTest.played.filter(sample =>
    Math.abs(sample.duration - duration) < .005 && sample.state === 'running').length,
  length,
)

const start = async page => {
  await page.getByRole('button', { name: '开始追逐' }).click()
  await page.getByRole('button', { name: /卧室惊醒/ }).click()
  await page.getByRole('button', { name: '进入宅邸' }).click()
}

try {
  const desktop = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  await instrument(desktop)
  const remote = []
  desktop.on('request', request => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== new URL(url).origin) remote.push(request.url())
  })
  await desktop.goto(url)
  await desktop.getByRole('button', { name: '别墅', exact: true }).click()
  assert.equal(await desktop.getByRole('button', { name: '音效', exact: true }).getAttribute('aria-pressed'), 'true')
  await start(desktop)
  await desktop.waitForFunction(() => window.whiteElmAudioTest.decoded.length === 11)
  assert.ok(await countClip(desktop, .13))
  await desktop.locator('.quick-choices').getByRole('button', { name: /翻南窗/ }).click()
  assert.equal(await countClip(desktop, 1.10), 0)
  await desktop.getByRole('button', { name: /确认执行/ }).click()
  await desktop.waitForFunction(() => window.whiteElmAudioTest.played.some(sample =>
    Math.abs(sample.duration - 1.10) < .005 && sample.state === 'running'))
  assert.equal(await countClip(desktop, 1.10), 1)

  await desktop.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('white-elm-villa.save.v1'))
    raw.state.sanity = 25
    raw.state.ending = null
    localStorage.setItem('white-elm-villa.save.v1', JSON.stringify(raw))
  })
  await desktop.reload()
  await desktop.getByRole('button', { name: '别墅', exact: true }).click()
  await desktop.getByRole('button', { name: /继续上局/ }).click()
  await desktop.waitForFunction(() => window.whiteElmAudioTest.played.some(sample =>
    Math.abs(sample.duration - .49) < .005 && sample.state === 'running'))
  await desktop.getByRole('button', { name: '门禁', exact: true }).click()
  const afterLeaving = await countClip(desktop, .49)
  await desktop.waitForTimeout(1100)
  assert.equal(await countClip(desktop, .49), afterLeaving)
  await desktop.getByRole('button', { name: '别墅', exact: true }).click()
  assert.ok(await desktop.locator('.turn-info').isVisible())
  await desktop.getByRole('button', { name: '暂停', exact: true }).click()
  const beforePause = await countClip(desktop, .49)
  await desktop.waitForTimeout(1100)
  assert.equal(await countClip(desktop, .49), beforePause)
  const toggle = desktop.getByRole('button', { name: '音效', exact: true })
  await toggle.click()
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false')
  await desktop.getByRole('button', { name: '继续行动' }).click()
  await desktop.waitForTimeout(1020)
  assert.equal(await countClip(desktop, .49), beforePause)
  await desktop.reload()
  await desktop.getByRole('button', { name: '别墅', exact: true }).click()
  assert.equal(await desktop.getByRole('button', { name: '音效', exact: true }).getAttribute('aria-pressed'), 'false')
  await desktop.getByRole('button', { name: '音效', exact: true }).click()
  await desktop.waitForFunction(() => window.whiteElmAudioTest.played.some(sample =>
    Math.abs(sample.duration - .13) < .005 && sample.state === 'running'))
  assert.deepEqual(remote, [])

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1,
  })
  await instrument(mobile)
  await mobile.goto(url)
  await mobile.getByRole('button', { name: '别墅', exact: true }).tap()
  await mobile.getByRole('button', { name: '开始追逐' }).tap()
  await mobile.waitForFunction(() => window.whiteElmAudioTest.played.some(sample => sample.state === 'running'))
  await mobile.waitForFunction(() => window.whiteElmAudioTest.decoded.length === 11)
  assert.ok(await countClip(mobile, .13))
  assert.deepEqual(faults, [])
  console.log('Web Audio SFX decoded and played after desktop click and mobile tap. Tactical delay, heartbeat, tab switch, pause, mute and preference reload passed.')
} finally {
  await browser.close()
}
