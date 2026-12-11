import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const url = process.env.WHITE_ELM_WEB ?? 'http://127.0.0.1:4182'
const browser = await chromium.launch({ channel: process.env.WHITE_ELM_BROWSER, headless: true })
const faults = []
const requests = []
const samples = new URL('../public/terminal-dialogue/examples/', import.meta.url)
const state = page => page.evaluate(() => JSON.parse(localStorage.getItem('white-elm.terminal.quit.v1')))
const nav = (page, name) => page.getByRole('navigation', { name: '终端导航' }).getByRole('button', { name, exact: true }).click()
const register = async page => {
  await page.getByRole('button', { name: '我抽烟了', exact: true }).click()
  await page.getByRole('button', { name: '确认登记' }).click()
}
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1,
    timezoneId: 'Asia/Shanghai', acceptDownloads: true,
  })
  page.on('pageerror', error => faults.push(error.message))
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== new URL(url).origin) requests.push(request.url())
  })
  await page.clock.install({ time: new Date('2026-12-11T22:00:00+08:00') })
  await page.goto(url)
  await page.getByRole('heading', { name: '分时门禁' }).waitFor()
  assert.equal(await page.locator('.terminal-health').textContent(), '演示模式')
  assert.equal(await page.locator('.terminal-app-row').count(), 3)
  await page.getByRole('button', { name: '开启临时管控' }).click()
  const temporary = page.getByRole('dialog', { name: '开启临时管控' })
  await temporary.getByLabel('时长（分钟）').fill('1')
  await temporary.getByRole('button', { name: '确认开启' }).click()
  await temporary.waitFor({ state: 'hidden' })
  const previewBlock = page.getByRole('button', { name: '预览 视频遮挡' })
  await previewBlock.click()
  const simulated = page.getByRole('dialog', { name: '演示遮挡 · 视频' })
  assert.match(await simulated.locator('.terminal-panel-flow > p').textContent(), /临时管控/)
  const blockArt = simulated.locator('img.terminal-scene-art')
  await blockArt.waitFor()
  await page.waitForFunction(() => document.querySelector('dialog[open] .terminal-scene-art')?.naturalWidth > 0)
  assert.match(await blockArt.getAttribute('src'), /myrrh-temporary\.webp$/)
  await simulated.getByRole('button', { name: '返回门禁' }).click()
  await page.clock.fastForward(61_000)
  await previewBlock.waitFor({ state: 'hidden' })

  await page.getByRole('button', { name: '角色包', exact: true }).click()
  const packPanel = page.getByRole('dialog', { name: '角色包' })
  await packPanel.locator('[data-event="smoke.early"]').waitFor()
  assert.ok(await packPanel.locator('[data-event="smoke.draw_locked"]').isVisible())
  const custom = JSON.parse(await readFile(new URL('myrrh.json', samples), 'utf8'))
  custom.name = '没药·导入验证'
  await packPanel.locator('input[type=file]').setInputFiles({
    name: 'local.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(custom)),
  })
  await packPanel.getByRole('button', { name: '应用 没药·导入验证的角色包' }).click()
  await packPanel.getByText('没药·导入验证的角色包已应用。').waitFor()
  const invalid = { ...custom, events: { idle: [{ id: 'V01', action: '查看终端。', line: '{unavailable}' }] } }
  await packPanel.locator('input[type=file]').setInputFiles({
    name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalid)),
  })
  assert.match(await packPanel.getByRole('alert').textContent(), /D01.*idle.*line.*unavailable/)
  const download = page.waitForEvent('download')
  await packPanel.getByRole('button', { name: '导出当前角色' }).click()
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  assert.equal(exported.name, custom.name)
  await packPanel.getByRole('button', { name: '关闭' }).click()

  await nav(page, '戒烟')
  await register(page)
  assert.equal((await state(page)).records.length, 1)
  assert.equal((await state(page)).records[0].draw, undefined)
  await page.getByRole('button', { name: '我想抽烟了' }).click()
  await page.locator('[data-event="craving.start"]').waitFor()
  assert.equal((await state(page)).records.length, 1)
  await page.clock.fastForward(76_000)
  await page.locator('[data-event="craving.tick_25"]').waitFor()
  await nav(page, '门禁')
  await page.clock.fastForward(76_000)
  await nav(page, '戒烟')
  assert.equal(await page.locator('.terminal-rescue .terminal-scene-signature strong').textContent(), '茴香')
  await page.clock.fastForward(76_000)
  assert.equal(await page.locator('.terminal-rescue .terminal-scene-signature strong').textContent(), '零陵香')
  await register(page)
  await page.locator('.terminal-result [data-event="smoke.draw_locked"]').waitFor()
  assert.equal(await page.locator('.terminal-result [data-event="quit.lapse_during_craving"]').count(), 1)
  const registered = await state(page)
  assert.equal(registered.records.length, 2)
  assert.equal(registered.rescue, null)
  assert.equal(registered.wins.length, 0)
  const result = await page.locator('.terminal-result .terminal-scene').textContent()
  await page.reload()
  await nav(page, '戒烟')
  assert.equal(await page.locator('.terminal-result .terminal-scene').textContent(), result)
  assert.deepEqual(await state(page), registered)

  await page.getByRole('button', { name: '我想抽烟了' }).click()
  await tabAwayUntilRescueEnds()
  assert.equal((await state(page)).wins.length, 1)
  assert.ok(await page.locator('[data-event="craving.win"]').isVisible())
  await page.clock.fastForward(30_000)
  assert.equal((await state(page)).wins.length, 1)

  await nav(page, '别墅')
  await page.getByRole('button', { name: '开始追逐' }).click()
  await page.getByRole('button', { name: /卧室惊醒/ }).click()
  await page.getByRole('button', { name: '进入宅邸' }).click()
  const gameBefore = await page.evaluate(() => localStorage.getItem('white-elm-villa.save.v1'))
  await nav(page, '门禁')
  await page.getByRole('button', { name: '开启反锁' }).click()
  const focus = page.getByRole('dialog', { name: '开启娱乐反锁' })
  await focus.getByLabel('时长（分钟）').fill('1')
  await focus.getByRole('button', { name: '确认开启' }).click()
  await focus.waitFor({ state: 'hidden' })
  await nav(page, '别墅')
  await page.locator('[data-event="gate.focus_blocked_villa"]').waitFor()
  assert.equal(await page.locator('.villa-view').isVisible(), false)
  await page.clock.fastForward(61_000)
  await page.locator('.villa-view .turn-info').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('white-elm-villa.save.v1')), gameBefore)
  await page.getByRole('button', { name: '暂停', exact: true }).click()
  await page.getByRole('button', { name: '主动投降' }).click()
  await page.getByRole('button', { name: '确认', exact: true }).click()
  await page.getByRole('button', { name: '真相复盘时间轴' }).waitFor()
  await nav(page, '门禁')
  await page.locator('[data-event="villa.return_ending"] blockquote').waitFor()
  await page.clock.fastForward(16 * 60_000)
  await nav(page, '设置')
  const settings = page.getByRole('main').filter({ has: page.getByRole('heading', { name: '设置', exact: true }) })
  await settings.getByRole('heading', { name: '本机备份' }).waitFor()
  const exportedBackup = page.waitForEvent('download')
  await settings.getByRole('button', { name: '导出本机备份' }).click()
  const backup = JSON.parse(await readFile(await (await exportedBackup).path(), 'utf8'))
  assert.equal(backup.format, 'white-elm-terminal')
  assert.equal(backup.quit.records.length, 2)
  assert.equal(backup.library.packs.myrrh.name, custom.name)
  assert.ok(backup.villa)
  for (const field of ['清空戒烟记录', '删除别墅存档']) {
    await settings.getByRole('button', { name: field, exact: true }).click()
    const deletion = page.getByRole('dialog', { name: field })
    await deletion.getByRole('button', { name: '确认删除' }).click()
    await deletion.waitFor({ state: 'hidden' })
  }
  assert.equal((await state(page)).records.length, 0)
  assert.equal(await page.evaluate(() => localStorage.getItem('white-elm-villa.save.v1')), null)
  await settings.getByLabel('剧情阅读方式').selectOption('concise')
  await settings.locator('input[type=file]').setInputFiles({
    name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
  })
  const restore = page.getByRole('dialog', { name: '恢复本机备份' })
  await restore.getByRole('button', { name: '确认恢复' }).click()
  await restore.waitFor({ state: 'hidden' })
  assert.deepEqual(await state(page), backup.quit)
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('white-elm-villa.save.v1'))), JSON.parse(backup.villa))
  assert.equal(await settings.getByLabel('剧情阅读方式').inputValue(), backup.display.reading)
  await settings.locator('input[type=file]').setInputFiles({
    name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...backup, quit: { ...backup.quit, records: [{}] } })),
  })
  await settings.getByRole('alert').getByText('戒烟记录格式无效。').waitFor()
  assert.deepEqual(await state(page), backup.quit)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.deepEqual(faults, [])
  assert.deepEqual(requests, [])
  console.log('Terminal mobile preview: temporary block, illustrated scenes, role packs, rescue relay, villa lock, and settings backup/restore passed.')

  async function tabAwayUntilRescueEnds() {
    await nav(page, '门禁')
    await page.clock.fastForward(301_000)
    await nav(page, '戒烟')
  }
} finally {
  await browser.close()
}
