import { useRef, useState } from 'react'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { exportSnapshot, importSnapshot } from '../game/saves.ts'
import { type GameState } from '../game/model.ts'
import { Icon } from './Art.tsx'

type PickResult = { ok: boolean; text?: string }
const NativeFiles = registerPlugin<{
  save(options: { name: string; text: string }): Promise<PickResult>
  open(): Promise<PickResult>
}>('SnapshotFiles')

export function Snapshots({ game, onImport }: { game: GameState | null; onImport: (state: GameState) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState('')
  const [feedback, setFeedback] = useState('')
  const [review, setReview] = useState<GameState | null>(null)
  const [spoilers, setSpoilers] = useState(false)
  const [busy, setBusy] = useState(false)
  const native = Capacitor.getPlatform() === 'android'
  async function handleExport() {
    if (!game || busy) return
    setFeedback('')
    const text = exportSnapshot(game)
    const name = `WhiteElm-${game.gameId.replace(/[^a-z0-9-]/gi, '').slice(0, 8) || 'save'}-t${game.completed}.txt`
    setBusy(true)
    try {
      if (native) {
        const result = await NativeFiles.save({ name, text })
        if (result.ok) setFeedback('存档文件已保存。')
      } else {
        const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = name
        anchor.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1500)
        setFeedback('已提交文件下载。')
      }
    } catch (err) { setFeedback(`导出失败 · ${err instanceof Error ? err.message : String(err)}`) }
    finally { setBusy(false) }
  }
  function check(text: string) {
    setFeedback('')
    setReview(null)
    try { setReview(importSnapshot(text)) }
    catch (err) { setFeedback(err instanceof Error ? err.message : '无法读取这份存档。') }
  }
  async function openFile() {
    if (!native) { input.current?.click(); return }
    if (busy) return
    setBusy(true)
    try {
      const result = await NativeFiles.open()
      if (result.ok && result.text) { setDraft(result.text); check(result.text) }
    } catch (err) { setFeedback(err instanceof Error ? err.message : String(err)) }
    finally { setBusy(false) }
  }
  return <div className="snapshot">
    <p>对局每轮自动保存。快照文本包含猎手坐标与木箱内容。</p>
    <div className="button-row">
      {game && <button className="button" onClick={handleExport} disabled={busy}><Icon name="archive" size={16}/>导出文件</button>}
      {game && <button className="button" onClick={() => setSpoilers(open => !open)}>{spoilers ? '收起快照' : '查看快照文本'}</button>}
      <button className="button" onClick={openFile} disabled={busy}>打开存档文件</button>
    </div>
    <input type="file" ref={input} accept=".txt,.json,text/plain,application/json" hidden onChange={async event => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return
      if (file.size > 16 * 1024 * 1024) { setFeedback('存档文件超过 16 MB。'); return }
      try { const text = await file.text(); setDraft(text); check(text) }
      catch { setFeedback('无法读取选定的文件。') }
    }}/>
    {spoilers && game && <textarea aria-label="当前快照文本" readOnly value={exportSnapshot(game)} onFocus={event => event.target.select()}/>}
    <label htmlFor="paste-save">粘贴存档快照</label>
    <textarea id="paste-save" value={draft} placeholder="粘贴【白榆存档快照】或 JSON" onChange={event => {
      setDraft(event.target.value); setReview(null); setFeedback('')
    }}/>
    {review && <p className="import-ready">快照有效。已完成 {review.completed} 轮，理智 {review.sanity}/{review.sanityMax}。恢复后将保存到本机存档。</p>}
    {feedback && <p role="status" className="import-ready">{feedback}</p>}
    <div className="button-row">
      <button className="button" disabled={!draft.trim() || busy} onClick={() => check(draft)}>校验快照</button>
      {review && <button className="button primary" onClick={() => onImport(review)}>恢复这局</button>}
    </div>
  </div>
}
