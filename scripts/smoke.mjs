import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from '@playwright/test'

const url = process.env.WHITE_ELM_WEB ?? 'http://127.0.0.1:4182'
const shots = process.env.WHITE_ELM_SHOTS
const browser = await chromium.launch({
  channel: process.env.WHITE_ELM_BROWSER,
  headless: true,
})
const errors = []
const remote = []
const attach = page => {
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== new URL(url).origin) remote.push(request.url())
  })
}
const screenshot = async (page, name) => {
  if (!shots) return
  await mkdir(shots, { recursive: true })
  await page.screenshot({ path: path.join(shots, name), animations: 'disabled' })
}
const openGame = async page => {
  await page.goto(url)
  await page.getByRole('button', { name: '别墅', exact: true }).click()
  await page.getByRole('button', { name: '开始追逐' }).click()
  await page.getByRole('button', { name: /卧室惊醒/ }).click()
  await page.getByRole('button', { name: '进入宅邸' }).click()
}
const save = page => page.evaluate(() => JSON.parse(localStorage.getItem('white-elm-villa.save.v1')))
try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 906 }, acceptDownloads: true })
  attach(desktop)
  await desktop.goto(url)
  await desktop.getByRole('button', { name: '别墅', exact: true }).click()
  await desktop.locator('.lobby-image img').evaluate(img => img.decode())
  await screenshot(desktop, 'Windows-封面.png')
  await openGame(desktop)
  assert.equal(await desktop.locator('.map-door.secret').count(), 0)
  assert.equal(await desktop.locator('.sighting').count(), 0)
  assert.equal(await desktop.locator('.quick-choices button').count(), 3)
  await desktop.locator('.quick-choices').getByRole('button', { name: '调查东墙细缝' }).click()
  await desktop.locator('.quick-choices').getByRole('button', { name: '躲进衣柜', exact: true }).click()
  assert.equal((await save(desktop)).completed_turns, 0)
  await desktop.getByRole('button', { name: /确认执行/ }).click()
  const settled = await save(desktop)
  assert.equal(settled.completed_turns, 1)
  assert.equal(settled.state.secret, true)
  assert.equal(settled.state.hide, 'wardrobe')
  assert.equal(await desktop.locator('.map-door.secret').count(), 1)
  await screenshot(desktop, 'Windows-对局.png')
  await desktop.getByRole('button', { name: '暂停', exact: true }).click()
  await desktop.getByRole('button', { name: '导入或导出存档' }).click()
  const downloading = desktop.waitForEvent('download')
  await desktop.getByRole('button', { name: '导出文件' }).click()
  const downloaded = await downloading
  const text = await readFile(await downloaded.path(), 'utf8')
  assert.ok(text.startsWith('【白榆存档快照】'))
  const paste = desktop.getByRole('textbox', { name: '粘贴存档快照' })
  await paste.fill(text)
  await desktop.getByRole('button', { name: '校验快照' }).click()
  await desktop.getByRole('button', { name: '恢复这局' }).click()
  assert.deepEqual(await save(desktop), settled)
  await desktop.reload()
  await desktop.getByRole('button', { name: '别墅', exact: true }).click()
  await desktop.getByRole('button', { name: /继续上局/ }).click()
  assert.equal(await desktop.locator('.turn-info strong').textContent(), '第 2 轮 / 20')
  await desktop.getByRole('button', { name: '暂停', exact: true }).click()
  await desktop.getByRole('button', { name: '主动投降' }).click()
  await desktop.getByRole('button', { name: '确认', exact: true }).click()
  await desktop.getByRole('button', { name: '真相复盘时间轴' }).click()
  assert.ok(await desktop.locator('.truth-list').isVisible())
  await desktop.getByRole('button', { name: '对局结算' }).click()
  assert.equal((await save(desktop)).completed_turns, 1)

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  attach(mobile)
  await openGame(mobile)
  assert.ok(await mobile.locator('.mobile-radar').isVisible())
  assert.equal(await mobile.locator('.desktop-plan').isVisible(), false)
  await mobile.getByRole('button', { name: '展开平面图' }).click()
  await mobile.locator('.map-modal').getByRole('button', { name: '1F', exact: true }).click()
  assert.equal(await mobile.locator('.map-modal .plan-room').count(), 11)
  await mobile.locator('.map-modal').getByRole('button', { name: '关闭' }).click()
  await mobile.locator('.mobile-switch').click()
  await mobile.locator('.quick-choices').getByRole('button', { name: '调查东墙细缝' }).click()
  assert.equal((await save(mobile)).completed_turns, 1)
  await mobile.getByRole('button', { name: /切换到对话模式/ }).click()
  assert.ok(await mobile.getByRole('button', { name: /当前：对话模式/ }).isVisible())
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await screenshot(mobile, 'Android-竖屏.png')

  const missing = await browser.newPage()
  attach(missing)
  await missing.route('**/cg_cover_villa.png', route => route.abort())
  await missing.goto(url)
  await missing.getByRole('button', { name: '别墅', exact: true }).click()
  await missing.locator('.lobby-image img').waitFor({ state: 'detached' })
  assert.ok(await missing.locator('.lobby-image .art-placeholder').isVisible())
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  console.log('Chromium desktop + 390px mobile, map privacy, sequential queue, direct turns, snapshot round trip, ending, and image fallback passed.')
} finally {
  await browser.close()
}
