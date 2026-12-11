import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkComplete, decodeLibrary, decodePack, defaultLibrary, events, resolveScene, rolePack, roles, scene, type Pack, type Variables } from '../src/terminal/dialogue.ts'
import { active, chooseDraw, defaultConfig, gateConfigLocked, gateScene, gateTransition, scheduleWindow, type AppUsage, type GateSnapshot } from '../src/terminal/gate.ts'
import {
  advanceQuit, beginRescue, initialQuit, readQuit, registerSmoke, rescueScene, setHistory, settleDraw, stopRescue, todayCount,
} from '../src/terminal/quit.ts'
import { DAY, MINUTE } from '../src/terminal/time.ts'

const start = new Date(2026, 11, 11, 10).getTime()
const source = (role: Pack['role'] = 'myrrh'): Pack => ({
  version: 2, role, name: role, address: '值班员', traits: [], events: {}, milestones: {},
})
const example = (id = 'V01') => ({ id, action: '打开记录。', line: '{address}，已记入。' })

test('急救独立于吸烟，达到 30:00 时即使急救中登记也不抽签', () => {
  const first = registerSmoke(initialQuit, 'first', start, 'myrrh')
  assert.equal(first.notice?.key, 'smoke.first')
  const rescue = beginRescue(first, 'rescue', start + 40 * MINUTE, 'fennel')
  assert.equal(rescue.anchor, start)
  assert.deepEqual(rescue.records, first.records)
  assert.equal(todayCount(rescue, start + 41 * MINUTE), 1)
  const next = registerSmoke(rescue, 'second', start + 42 * MINUTE, 'tonka')
  assert.equal(next.notice?.key, 'quit.lapse_during_craving')
  assert.equal(next.notice?.role, 'fennel')
  assert.equal(next.records[1].draw, undefined)
  assert.equal(next.anchor, start + 42 * MINUTE)
  assert.equal(next.rescue, null)
  assert.equal(registerSmoke(first, 'boundary', start + 30 * MINUTE, 'myrrh').records[1].draw, undefined)
  assert.equal(registerSmoke(first, 'early', start + 30 * MINUTE - 1000, 'myrrh').records[1].draw?.status, 'pending')
})

test('填入历史起点不补记一支，跨午夜按实际间隔登记，重试复用结尾', () => {
  const before = new Date(2026, 11, 11, 23, 50).getTime()
  const after = new Date(2026, 11, 12, 0, 10).getTime()
  const history = setHistory(initialQuit, before - MINUTE, before, 'myrrh')
  assert.equal(history.records.length, 0)
  assert.equal(history.notice?.key, 'quit.start')
  const first = registerSmoke(initialQuit, 'yesterday', before, 'myrrh')
  const early = registerSmoke(first, 'today', after, 'tonka')
  assert.equal(early.notice?.key, 'smoke.early')
  assert.equal(todayCount(early, after), 1)
  assert.equal(early.notice?.variables.gap, '20 分')
  const recovered = readQuit(JSON.stringify(early))
  assert.equal(registerSmoke(recovered, 'today', after + 1000, 'fennel'), recovered)
  const locked = settleDraw(recovered, 'today', {
    status: 'locked', appId: 'video', appName: '视频', endsAt: after + 15 * MINUTE,
  })
  assert.equal(locked.notice?.ending?.key, 'smoke.draw_locked')
  assert.equal(locked.notice?.ending?.variables.singleLockUntil, '12/12 00:25')
  assert.equal(locked.notice?.variables.nextEligibleAt, '12/12 00:40')
  assert.equal(settleDraw(locked, 'today', { status: 'empty' }), locked)
  assert.equal(registerSmoke(locked, 'again', after + MINUTE, 'tonka').notice?.key, 'smoke.early_again')
  assert.equal(settleDraw(recovered, 'today', { status: 'empty' }).notice?.ending?.key, 'smoke.draw_empty')
  assert.equal(settleDraw(recovered, 'today', { status: 'failed' }).notice?.ending?.key, 'smoke.draw_failed')
})

test('熄屏后按截止点恢复，胜场只结算一次，提前停止保持原记录', () => {
  const first = registerSmoke(initialQuit, 'first', start - 10 * MINUTE, 'tonka')
  const next = beginRescue(first, 'relay', start, 'fennel')
  assert.ok(next.rescue)
  assert.deepEqual([0, 75, 150, 225].map(seconds => rescueScene(next.rescue!, start + seconds * 1000).role),
    ['fennel', 'myrrh', 'fennel', 'tonka'])
  const stopped = stopRescue(next, start + 2 * MINUTE, 'myrrh')
  assert.equal(stopped.notice?.role, 'fennel')
  assert.equal(stopped.anchor, first.anchor)
  assert.equal(stopped.wins.length, 0)
  const onDeadline = registerSmoke(next, 'after', start + 5 * MINUTE, 'myrrh')
  assert.equal(onDeadline.notice?.key, 'smoke.early')
  assert.deepEqual(onDeadline.wins, ['relay'])
  assert.equal(advanceQuit(onDeadline, start + 6 * MINUTE, 'myrrh'), onDeadline)
  const lapse = registerSmoke(next, 'during', start + 5 * MINUTE - 1, 'myrrh')
  assert.equal(lapse.notice?.role, 'fennel')
  assert.equal(advanceQuit(lapse, start + 5 * MINUTE, 'tonka').wins.length, 0)
  const milestone = advanceQuit(first, first.anchor! + DAY, 'tonka')
  assert.equal(milestone.milestones['milestones.day_1'].role, 'tonka')
  assert.equal(advanceQuit(milestone, first.anchor! + DAY + 1, 'myrrh'), milestone)
})

test('跨午夜保持同一配额周期，白名单与独立锁逐项判断', () => {
  const before = new Date(2026, 11, 11, 23, 50).getTime()
  const after = new Date(2026, 11, 12, 0, 10).getTime()
  assert.deepEqual(scheduleWindow(defaultConfig.schedule, before), scheduleWindow(defaultConfig.schedule, after))
  assert.equal(scheduleWindow(defaultConfig.schedule, new Date(2026, 11, 12, 7).getTime()), null)
  const video: AppUsage = { id: 'video', name: '视频', protected: false, usedMs: 20 * MINUTE }
  const phone: AppUsage = { id: 'phone', name: '电话', protected: true, usedMs: 30 * MINUTE }
  const config = { ...defaultConfig, quotas: { video: 15, phone: 1, villa: 1 }, protectedApps: ['emergency'] }
  const request = { id: 'registration', at: after, role: 'myrrh' as const }
  const draw = chooseDraw([phone, video], config, null, [], request, after, true, () => 0)
  assert.ok(draw.lock)
  assert.equal(draw.lock.appId, 'video')
  assert.equal(chooseDraw([phone], config, null, [], request, after, true, () => 0).result.status, 'empty')
  assert.equal(chooseDraw([video], config, null, [draw.lock], request, after + 1, true, () => 0).result.status, 'empty')
  assert.equal(chooseDraw([video], config, null, [], request, after, false, () => 0).result.status, 'failed')
  const focus = { id: 'focus', role: 'fennel' as const, start: after, end: after + 5 * MINUTE }
  const snapshot: GateSnapshot = {
    health: 'demo', usageAccess: false, serviceEnabled: false, serviceConnected: false,
    batteryOptimizationExempt: null, quotaResetAt: null, quotaResetAvailableAt: null,
    config, apps: [video, phone], scheduled: scheduleWindow(config.schedule, after),
    focus, temporary: null, locks: [draw.lock], event: null,
  }
  assert.equal(gateScene(snapshot, phone, after, 'tonka'), null)
  assert.equal(gateScene(snapshot, video, after, 'tonka')?.key, 'gate.focus_blocked')
  assert.equal(gateScene(snapshot, video, focus.end, 'tonka')?.key, 'smoke.lock_blocked')
  assert.equal(active(draw.lock, draw.lock.end), null)
  assert.equal(gateScene(snapshot, video, draw.lock.end, 'tonka')?.key, 'gate.blocked')
})

test('临时管控立即锁住名单内应用，独立于排班和剩余配额', () => {
  const video = { id: 'demo.video', name: '视频', protected: false, usedMs: 0 }
  const tool = { id: 'demo.tool', name: '工具', protected: false, usedMs: 0 }
  const phone = { id: 'demo.phone', name: '电话', protected: true, usedMs: null }
  const unlisted = { id: 'demo.other', name: '其他', protected: false, usedMs: 0 }
  const temporary = { id: 'manual', start, end: start + MINUTE, role: 'fennel' as const }
  const snapshot: GateSnapshot = {
    health: 'ready', usageAccess: true, serviceEnabled: true, serviceConnected: true,
    batteryOptimizationExempt: null, quotaResetAt: null, quotaResetAvailableAt: null,
    config: { ...defaultConfig, quotas: { [video.id]: 40, [tool.id]: 40, [phone.id]: 40 }, protectedApps: [tool.id] },
    apps: [video, tool, phone, unlisted], scheduled: null, focus: null, temporary, locks: [], event: null,
  }
  assert.equal(gateScene(snapshot, video, start + 1, 'fennel')?.id, 'manual:block:manual:' + video.id)
  for (const app of [tool, phone, unlisted]) assert.equal(gateScene(snapshot, app, start + 1, 'fennel'), null)
  const inSchedule = { ...snapshot, scheduled: { start, end: start + 4 * MINUTE } }
  assert.equal(gateScene(inSchedule, { ...video, usedMs: null }, start + 1, 'fennel')?.key, 'gate.manual_start')
  assert.equal(gateConfigLocked(inSchedule, start + 1), true)
  assert.equal(gateConfigLocked(inSchedule, temporary.end), false)
  assert.equal(gateScene(inSchedule, video, temporary.end, 'fennel'), null)
})

test('局部角色包校验、旧字符串转换、差分配对与安全变量替换', () => {
  const authored = source()
  authored.events['smoke.early'] = [example('V04')]
  authored.events['smoke.draw_empty'] = [example('V01'), { ...example('V04'), line: '没有选中应用。' }]
  const pack = decodePack(authored)
  const library = { ...defaultLibrary, packs: { myrrh: pack } }
  const trigger = scene('smoke.early', 'myrrh', 'registration', {}, { key: 'smoke.draw_empty', variables: {} })
  const result = resolveScene(trigger, library)
  assert.equal(result.main.id, 'V04')
  assert.equal(result.main.line, '值班员，已记入。')
  assert.equal(result.ending?.id, 'V04')
  assert.equal(result.ending?.line, '没有选中应用。')
  assert.deepEqual(resolveScene(trigger, library), result)
  assert.throws(() => decodePack({ ...pack, events: { 'smoke.early': [
    example(), { ...example(), line: '{drawApp}' },
  ] } }), /S06.*差分编号重复[\s\S]*S06.*line.*drawApp/)
  assert.throws(() => decodePack({ ...pack, milestones: { day_2: [example()] } }), /day_2/)
  const legacy = decodePack({ ...source(), version: 1, events: { idle: ['{address}，你好。'] } })
  assert.equal(legacy.events.idle[0].line, '{address}，你好。')
})

test('重开时恢复待应用稿件，并继续播放已应用的演出', () => {
  const applied = { ...source(), events: { idle: [{ ...example(), line: '当前演出。' }] } }
  const draft = { ...source(), events: { idle: [{ ...example(), line: '待应用演出。' }] } }
  const library = decodeLibrary(JSON.parse(JSON.stringify({
    ...defaultLibrary, packs: { myrrh: applied }, draft: [draft],
  })))
  assert.deepEqual(library.draft, [draft])
  assert.equal(resolveScene(scene('idle', 'myrrh', 'sample'), library).main.line, '当前演出。')
  assert.deepEqual(decodeLibrary({ ...library, draft: [null] }), { ...defaultLibrary, packs: { myrrh: applied } })
})

test('每轮急救可抽到同一触发点的任意差分，重读后仍沿用本轮差分', () => {
  const authored = source('fennel')
  const variants = Array.from({ length: 12 }, (_, index) => ({
    ...example('V' + String(index + 1).padStart(2, '0')), line: '开场 ' + (index + 1),
  }))
  authored.events['craving.start'] = variants
  const library = { ...defaultLibrary, packs: { fennel: decodePack(authored) } }
  const drawn = new Set<string>()
  for (let index = 0; index < 256; index++) {
    const started = beginRescue(initialQuit, 'rescue-' + index, start, 'fennel')
    const recovered = readQuit(JSON.stringify(started))
    const opening = resolveScene(rescueScene(started.rescue!, start), library)
    const afterReload = resolveScene(rescueScene(recovered.rescue!, start + 1000), library)
    assert.deepEqual(afterReload, opening)
    drawn.add(opening.main.id)
  }
  assert.deepEqual(drawn, new Set(variants.map(variant => variant.id)))
})

test('首次安装的三张默认卡均包含新增演出和原来的急救差分', () => {
  const keys = ['gate.app_first_release', 'gate.quota_reset', 'gate.config_saved', 'gate.service_restored', 'villa.return_ending']
  for (const role of roles) {
    const pack = rolePack(defaultLibrary, role)
    const variables: Variables = { app: '视频', remaining: '10:00', quota: '15 分钟', ending: '黎明', address: pack.address }
    for (const key of keys) {
      assert.equal(pack.events[key].length, 2)
      const rendered = resolveScene(scene(key, role, 'new-install', variables), defaultLibrary)
      const selected = pack.events[key].find(item => item.id === rendered.main.id)!
      assert.equal(rendered.main.line, selected.line.replace(/\{(\w+)\}/g, (_, name) => String(variables[name])))
    }
  }
  assert.equal(rolePack(defaultLibrary, 'fennel').events['craving.start'].length, 23)
})

test('新增门禁演出只在归零、实际修改配额或恢复连接时触发', () => {
  const before: GateSnapshot = {
    health: 'ready', usageAccess: true, serviceEnabled: true, serviceConnected: true,
    batteryOptimizationExempt: true, quotaResetAt: null, quotaResetAvailableAt: null, config: defaultConfig,
    apps: [{ id: 'video', name: '视频', protected: false, usedMs: 0 }],
    focus: null, temporary: null, scheduled: null, locks: [], event: null,
  }
  const transition = (previous: GateSnapshot, next: GateSnapshot) => gateTransition(previous, next, start, start - 10, 'myrrh')
  const next = { ...before, config: { ...defaultConfig, quotas: { video: 15 } } }
  assert.deepEqual(transition(before, next)?.variables, { app: '视频', quota: '15 分' })
  assert.equal(transition(before, next)?.key, 'gate.config_saved')
  assert.equal(transition(next, { ...next, quotaResetAt: start })?.key, 'gate.quota_reset')
  assert.equal(transition(next, next), null)
  assert.equal(transition({ ...before, health: 'interrupted' }, before)?.key, 'gate.service_restored')
  assert.equal(transition({ ...before, health: 'setup' }, before), null)
})

test('完整包验收覆盖目录、三个角色、长程里程碑和十个差分', () => {
  const packs = Object.fromEntries(roles.map(role => {
    const pack = source(role)
    for (const entry of events) {
      const variants = Array.from({ length: 10 }, (_, index) => example('V' + String(index + 1).padStart(2, '0')))
      if (entry.storage === 'milestones') pack.milestones[entry.key.split('.')[1]] = variants
      else pack.events[entry.key] = variants
    }
    return [role, decodePack(pack)]
  }))
  assert.deepEqual(checkComplete(packs), [])
  delete packs.fennel
  delete packs.myrrh.milestones.day_90
  packs.tonka.events['gate.warning'].pop()
  const issues = checkComplete(packs)
  assert.ok(issues.some(issue => /缺少角色 fennel/.test(issue)))
  assert.ok(issues.some(issue => /M07.*V10/.test(issue)))
  assert.ok(issues.some(issue => /G05.*V10/.test(issue)))
})
