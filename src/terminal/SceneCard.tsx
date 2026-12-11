import { Icon } from '../ui/Art.tsx'
import { resolveScene, type Library, type Scene } from './dialogue.ts'

export function SceneCard({ value, library, variant, dense = false }: {
  value: Scene; library: Library; variant?: string; dense?: boolean
}) {
  const performance = resolveScene(value, library, variant)
  return <article className={'terminal-scene ' + (dense ? 'terminal-scene-dense' : '')} data-role={performance.role}>
    <div className="terminal-scene-signature"><Icon name="person" size={15}/><strong>{performance.name}</strong>
      {variant && <small>{performance.main.id}</small>}
    </div>
    {[performance.main, ...(performance.ending ? [performance.ending] : [])].map((beat, index) =>
      <div className="terminal-beat" key={beat.key} data-event={beat.key}>
        {index > 0 && <span className="terminal-beat-heading">抽签结果</span>}
        <p className="terminal-action">{beat.action}</p>
        <blockquote>“{beat.line}”</blockquote>
        {beat.reactions?.map((reaction, reactionIndex) => <div className="terminal-reaction" key={reactionIndex}>
          <strong>{reaction.name}</strong>{reaction.action && <span>{reaction.action}</span>}
          {reaction.line && <span>“{reaction.line}”</span>}
        </div>)}
        {beat.afterAction && <p className="terminal-action">{beat.afterAction}</p>}
      </div>)}
  </article>
}
