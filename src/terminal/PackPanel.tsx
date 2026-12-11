import { useRef, useState } from 'react'
import { NativeFiles, downloadText } from '../local-files.ts'
import { Modal } from '../ui/Modal.tsx'
import { decodePackFile, events, rolePack, roles, scene, type Library, type Pack, type Role, type Variables } from './dialogue.ts'
import { onAndroid } from './platform.ts'
import { SceneCard } from './SceneCard.tsx'

const sampleValues: Variables = {
  app: '视频', scope: '娱乐', quota: '40 分钟', used: '40 分钟', remaining: '02:30',
  duration: '5 分钟', elapsed: '2 分钟 30 秒', endsAt: '12/11 23:15',
  streak: '1 天 2 小时', previousStreak: '20 分钟', todayCount: 2, gap: '20 分钟', shortfall: '10 分钟',
  nextEligibleAt: '12/11 23:30', drawApp: '视频', singleLockDuration: '15 分钟',
  singleLockUntil: '12/11 23:15', singleLockRemaining: '12:30', wins: 1, milestone: '1 天',
}

function authoredScene(pack: Pack, preferred: string) {
  const keys = [...Object.keys(pack.events), ...Object.keys(pack.milestones).map(key => 'milestones.' + key)]
  return keys.includes(preferred) ? preferred : keys[0] ?? preferred
}

export function PackPanel({ library, commit, onClose }: {
  library: Library; commit: (next: Library) => Promise<void>; onClose: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [role, setRole] = useState<Role>(library.duty)
  const [event, setEvent] = useState(() => library.packs[role] ? authoredScene(library.packs[role], 'idle') : 'smoke.early')
  const [ending, setEnding] = useState('smoke.draw_locked')
  const [draft, setDraft] = useState<Pack[]>([])
  const [variant, setVariant] = useState('')
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const previewLibrary = draft.length ? {
    ...library, packs: { ...library.packs, ...Object.fromEntries(draft.map(pack => [pack.role, pack])) },
  } : library
  const pack = rolePack(previewLibrary, role)
  const definition = events.find(candidate => candidate.key === event)
  const variants = event.startsWith('milestones.') ? pack.milestones[event.split('.')[1]] : pack.events[event]
  const localScene = !!previewLibrary.packs[role] && !!variants?.length
  const performance = scene(event, role, 'sample:' + event, sampleValues,
    definition?.continuations?.includes(ending) ? { key: ending, variables: sampleValues } : undefined)

  function report(message: string, failed = false) {
    setFeedback(message)
    setError(failed)
  }

  function check(raw: string) {
    setDraft([])
    try {
      let source: unknown
      try { source = JSON.parse(raw.replace(/^\uFEFF/, '')) }
      catch { throw new Error('请选择 JSON 角色包。原始 ZIP 或 Markdown 演出稿需要先转换。') }
      const next = decodePackFile(source)
      const featured = next.find(pack => pack.role === role) ?? next[0]
      setDraft(next)
      setRole(featured.role)
      setVariant('')
      setEvent(authoredScene(featured, event))
      report(next.map(pack => pack.name).join('、') + '的演出已通过校验，可以预览或应用。')
    } catch (cause) { report(cause instanceof Error ? cause.message : '无法读取角色包。', true) }
  }

  async function openFile() {
    if (!onAndroid) { input.current?.click(); return }
    setBusy(true)
    try {
      const result = await NativeFiles.open()
      if (result.ok && result.text !== undefined) check(result.text)
    } catch (cause) { report(cause instanceof Error ? cause.message : '无法打开角色包。', true) }
    finally { setBusy(false) }
  }

  async function change(next: Library, message: string) {
    setBusy(true)
    try { await commit(next); setDraft([]); setVariant(''); report(message) }
    catch (cause) { report(cause instanceof Error ? cause.message : '无法应用角色包。', true) }
    finally { setBusy(false) }
  }

  async function exportPack() {
    const name = 'white-elm-' + role + '.json'
    const text = JSON.stringify(rolePack(library, role), null, 2) + '\n'
    setBusy(true)
    try {
      if (onAndroid) {
        if (!(await NativeFiles.save({ name, text, mime: 'application/json' })).ok) return
      } else downloadText(name, text, 'application/json')
      report('角色包已导出。')
    } catch (cause) { report(cause instanceof Error ? cause.message : '无法导出角色包。', true) }
    finally { setBusy(false) }
  }

  return <Modal title="角色包" onClose={busy ? undefined : onClose} className="terminal-modal">
    <div className="terminal-panel-flow">
      <div className="terminal-actions">
        <button className="terminal-button primary" onClick={openFile} disabled={busy}>选择本地 JSON</button>
        <button className="terminal-button" onClick={exportPack} disabled={busy}>导出当前角色</button>
      </div>
      <p className="terminal-muted">导入后点「应用」，演出会在对应门禁、戒烟事件发生时出现。也可以在这里直接预览。</p>
      <input type="file" ref={input} hidden accept=".json,application/json" onChange={async changeEvent => {
        const file = changeEvent.target.files?.[0]
        changeEvent.target.value = ''
        if (!file) return
        if (file.size > 16 * 1024 * 1024) { setDraft([]); report('角色包超过 16 MB。', true); return }
        setBusy(true)
        try { check(await file.text()) }
        catch { setDraft([]); report('无法读取选定的文件。', true) }
        finally { setBusy(false) }
      }}/>
      {feedback && <p className={'terminal-feedback ' + (error ? 'terminal-error' : '')} role={error ? 'alert' : 'status'}>{feedback}</p>}
      {!!draft.length && <div className="terminal-actions">
        <button className="terminal-button primary" disabled={busy} onClick={() => void change(
          previewLibrary, draft.map(pack => pack.name).join('、') + '的角色包已应用。',
        )}>{draft.length === 1 ? '应用 ' + draft[0].name + '的角色包' : '应用全部 ' + draft.length + ' 个角色包'}</button>
      </div>}
      <div className="terminal-field-grid">
        <label>预览角色<select value={role} onChange={changeEvent => {
          const next = changeEvent.target.value as Role
          const custom = previewLibrary.packs[next]
          setRole(next); setVariant('')
          if (custom) setEvent(authoredScene(custom, event))
        }}>
          {roles.map(id => <option key={id} value={id}>{rolePack(previewLibrary, id).name}
            {draft.some(pack => pack.role === id) ? '（待应用）' : library.packs[id] ? '（已应用）' : ''}
          </option>)}
        </select></label>
        <label>预览场景<select value={event} onChange={changeEvent => { setEvent(changeEvent.target.value); setVariant('') }}>
          {events.map(entry => <option key={entry.code} value={entry.key}>{entry.code} · {entry.label}</option>)}
        </select></label>
        {definition?.continuations && <label>预览结尾<select value={ending} onChange={changeEvent => setEnding(changeEvent.target.value)}>
          <option value="">只看主段</option>
          {definition.continuations.map(key => <option key={key} value={key}>{events.find(entry => entry.key === key)?.label}</option>)}
        </select></label>}
        {!!variants?.length && <label>差分<select value={variant} onChange={changeEvent => setVariant(changeEvent.target.value)}>
          <option value="">自动选取</option>
          {variants.map(item => <option key={item.id}>{item.id}</option>)}
        </select></label>}
      </div>
      <p className="terminal-muted">{localScene ? '本地演出 · ' + variants.length + ' 套差分' : '该场景使用内置演出'}</p>
      <SceneCard value={performance} library={previewLibrary} variant={variant || undefined}/>
      {!draft.length && library.packs[role] && <div className="terminal-actions">
        <button className="terminal-button" disabled={busy} onClick={() => {
          const packs = { ...library.packs }
          delete packs[role]
          void change({ ...library, packs }, '已恢复该角色的默认演出。')
        }}>恢复默认</button>
      </div>}
    </div>
  </Modal>
}
