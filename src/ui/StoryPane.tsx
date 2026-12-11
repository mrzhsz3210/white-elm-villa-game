import { type ReactNode } from 'react'
import { ROOMS, HUNTER_NAMES, FLOOR_NAMES } from '../game/world.ts'
import { TURN_SECONDS, spotHere, type GameState, type GameEvent, type EndingId } from '../game/model.ts'
import { ENDS, REASONS } from '../game/mechanics.ts'
import { timeLabel, visibleHunter } from '../game/options.ts'
import { COVER, EMBLEM, ENDING_ART, PORTRAITS, PRESENTATION_MAP, eventArt, eventTone } from '../presentation_map.ts'
import { matchStory, storyText, type Match, type StoryIndex, type Reading, type Choice } from '../story.ts'
import { Art, Icon } from './Art.tsx'

export function StoryCards({ matches, mode, loss }: { matches: Match[]; mode: Reading; loss?: number }) {
  return <>
    {matches.map(match => {
      const copy = storyText(match, mode)
      if (!copy.body && !copy.scent && !copy.sanity) return null
      return <div className="story-cards" key={match.id} data-story-entry={match.id}>
        {copy.body && <p className="prose story-copy">{copy.body}</p>}
        {copy.scent && <div className="scent-card"><h3><Icon name="spark" size={15}/>嗅觉残留</h3><p className="story-copy">{copy.scent}</p></div>}
        {copy.sanity && <div className="sanity-card"><h3>理智侵蚀 {typeof loss === 'number' && loss > 0 && <span>−{loss}</span>}</h3><p className="story-copy">{copy.sanity}</p></div>}
      </div>
    })}
  </>
}

export function SceneFeed({ state, index, mode, onChoice, preferredEntry, children }: {
  state: GameState
  index: StoryIndex
  mode: Reading
  onChoice: (choice: Choice) => void
  preferredEntry?: string
  children?: ReactNode
}) {
  const turn = state.completed
  const events = state.events.filter(event => event.visibility === 'player' && event.turn === turn && !event.id.startsWith('dice.'))
  const hunter = visibleHunter(state)
  const matchesFor = (event: GameEvent) => matchStory(index, event, 'player')
    .filter(({ entry }) => entry.kind === 'scene' || entry.kind === 'branch')
    .sort((a, b) => Number(b.id === preferredEntry) - Number(a.id === preferredEntry))
  const lost = events.filter(event => event.id === 'sanity.lost').reduce((sum, event) => sum + Number(event.facts.amount ?? 0), 0)
  const scent = state.signals.find(signal => signal.kind === 'scent')
  const sound = [...new Set(state.signals.filter(signal => signal.kind === 'sound').map(signal => signal.text))]
  const wroteScent = events.some(event => matchesFor(event).some(match => Boolean(match.entry.variants.scent)))
  return <section className={`panel story-panel ${state.watch ? 'under-watch' : ''}`}>
    <header className="story-heading">
      <div className="story-place">
        <p className="eyebrow">{FLOOR_NAMES[ROOMS[state.room].floor]} <span>·</span> {ROOMS[state.room].floor}</p>
        <h1>{ROOMS[state.room].name}</h1>
        {state.hide && <p className="hide-tag"><Icon name="eye" size={15}/> 藏在{spotHere(state)?.name}</p>}
      </div>
      <div className={`story-stamp ${hunter ? 'has-sighting' : ''}`}><span/>{hunter ? '猎手现身' : '行动记录'}</div>
    </header>
    {state.watch && <div className="watch-banner" role="alert"><Icon name="eye" size={16}/>她就在缝隙外。下一轮仍留在原处，她就会掀开藏身处。</div>}
    <div key={turn} className={`scene-page ${lost ? 'shake' : ''}`}>
      {hunter && <aside className={`portrait-drawer ${hunter}`} key={hunter}>
        <Art file={PORTRAITS[hunter]} tone={hunter} glyph="person" label={HUNTER_NAMES[hunter]} className="portrait"/>
        <div className="portrait-label">{HUNTER_NAMES[hunter]}</div>
      </aside>}
      {(events.length === 0 && !sound.length) && <p className="muted">这一轮没有新的动静。</p>}
      {events.map((event, i) => {
        const matches = matchesFor(event)
        const authored = matches.some(match => {
          const copy = storyText(match, mode)
          return Boolean(copy.body || copy.scent || copy.sanity)
        })
        const art = eventArt(event)
        const loss = event.id === 'sanity.lost' ? Number(event.facts.amount ?? 0) : undefined
        const text = event.id === 'myrrh.watch.started' ? '' : event.text
        const stat = event.id === 'sanity.restored' ? `理智 +${event.facts.amount}` : undefined
        if (!text && !matches.length && !stat) return null
        return <article className={`feed-entry ${loss ? 'has-loss' : ''}`} key={`${event.id}-${i}`}>
          {authored ? <StoryCards matches={matches} mode={mode} loss={loss || lost}/> : text && <p>{text}</p>}
          {!!loss && !matches.some(match => match.entry.variants.sanity) && <span className="loss-pill">理智 −{loss}</span>}
          {stat && <span className="gain-pill">{stat}</span>}
          {art && <Art file={art} tone={eventTone(event)} glyph="bag" className="found-art"/>}
          {matches.flatMap(({ entry }) => Object.values(entry.choices ?? {})).map((choice, choiceId) =>
            <button key={choiceId} className="button branch-action" onClick={() => onChoice(choice)}>{choice.label}</button>)}
        </article>
      })}
      {sound.length > 0 && <p className="heard-text"><Icon name="eye" size={14}/>{sound.join(' ')}</p>}
      {scent && !wroteScent && <div className="scent-card"><h3><Icon name="spark" size={15}/>嗅觉残留</h3><p>{scent.text}</p></div>}
    </div>
    {children}
  </section>
}

export function LobbyArt({ children, className = '', image = COVER }: { children: ReactNode; className?: string; image?: string }) {
  return <main className={`lobby ${className}`}>
    <Art file={image} label="白榆温特家别墅" className="lobby-image" glyph="moon"/>
    <div className="lobby-shade"/>
    <div className="lobby-content">{children}</div>
  </main>
}

export function Brand({ subtitle }: { subtitle?: string }) {
  return <div className="brand">
    <img src={EMBLEM} alt="" className="brand-mark"/>
    <div><strong>白榆温特家别墅</strong>{subtitle && <small>{subtitle}</small>}</div>
  </div>
}

export function TitleLogo() {
  return <><img src={EMBLEM} alt="" className="cover-mark"/><h1 className="cover-title">白榆温特家<span>别墅</span></h1></>
}

type ReplayTab = 'result' | 'truth' | 'photo' | 'intense' | 'later'
export function EndingScreen({ state, index, mode, tab, onTab, onMenu, onSave }: {
  state: GameState
  index: StoryIndex
  mode: Reading
  tab: ReplayTab
  onTab: (tab: ReplayTab) => void
  onMenu: () => void
  onSave: () => void
}) {
  const ending = state.ending!
  const outcome = ENDS[ending.id]
  const title = ending.photo && tab !== 'truth' ? '闪光灯下的留影' : outcome.title
  const revealed = tab === 'truth'
  const picture = tab === 'photo' ? PRESENTATION_MAP['egg.crossdress.photo'].cg_img : ENDING_ART[ending.id].cg_img
  const matches = state.events.flatMap(event => matchStory(index, event, 'player', ending.id))
  const intense = 'ending.captured.intense'
  const later = 'ending.longterm'
  const closing = matches.filter(({ entry, id, event }) => {
    if (tab === 'photo') return event.id === 'egg.crossdress.photo'
    if (tab === 'intense') return id === intense
    if (tab === 'later') return id === later
    return entry.kind === 'ending' && event.id !== 'egg.crossdress.photo' && id !== intense && id !== later
  })
  const firstGathering = state.events.find(event => event.id === 'hunter.gathering')
  const truth = state.events.flatMap(event => {
    const entries = matchStory(index, event, 'truth', ending.id)
      .filter(({ id }) => id !== 'scene.inter.hunter' || event === firstGathering)
    return event.visibility === 'postgame_or_author' || entries.length ? [{ event, entries }] : []
  })
  return <LobbyArt image={picture} className={`ending-screen ${outcome.success ? 'victory' : ''}`}>
    <div className="ending-card">
      <div className="ending-kicker"><Icon name={outcome.success ? 'sun' : 'moon'}/>{outcome.success ? '脱身成功' : '追逐结束'}</div>
      <h1>{title}</h1>
      <nav className="ending-tabs" aria-label="结局内容">
        <button className={tab === 'result' ? 'active' : ''} onClick={() => onTab('result')}>对局结算</button>
        <button className={revealed ? 'active' : ''} onClick={() => onTab('truth')}>真相复盘时间轴</button>
        {ending.photo && <button className={tab === 'photo' ? 'active' : ''} onClick={() => onTab('photo')}>留影</button>}
        {matches.some(({ id }) => id === intense) && <button className={tab === 'intense' ? 'active' : ''} onClick={() => onTab('intense')}>另一版结局</button>}
        {matches.some(({ id }) => id === later) && <button className={tab === 'later' ? 'active' : ''} onClick={() => onTab('later')}>后日谈</button>}
      </nav>
      {revealed ? <div className="truth-list">
        {truth.length === 0 && <p className="muted">本局没有触发隐藏视角。</p>}
        {truth.map(({ event, entries }, i) => <article key={i}>
          <span className="timeline-time">{event.turn === 0 ? '开局' : `第 ${Math.min(event.turn, state.completed) || 1} 轮`}</span>
          {entries.length ? <StoryCards matches={entries} mode={mode}/> : <p>{event.text}</p>}
        </article>)}
      </div> : <>
        <p className="ending-reason">{REASONS[ending.reason]} · {FLOOR_NAMES[ROOMS[ending.room].floor]}{ROOMS[ending.room].name}</p>
        <div className="ending-stats">
          <div><strong>{timeLabel(ending.completed * TURN_SECONDS)}</strong><small>存活时间</small></div>
          <div><strong>{state.sanity}<span>/{state.sanityMax}</span></strong><small>剩余理智</small></div>
          <div><strong>{Object.values(state.loot).filter(item => item.placed === 'carried' || item.placed === 'worn').length}<span>/6</span></strong><small>收集品</small></div>
        </div>
        {closing.length > 0 && <StoryCards matches={closing} mode={mode}/>}
      </>}
      <div className="button-row"><button className="button primary" onClick={onMenu}>返回开局</button>
        <button className="button" onClick={onSave}><Icon name="archive"/>存档</button></div>
    </div>
  </LobbyArt>
}

export function openingMatches(index: StoryIndex, events: GameEvent[], next?: string, ending?: EndingId) {
  const matched = events.flatMap(event => matchStory(index, event, 'player', ending).filter(({ entry }) => entry.kind === 'opening'))
  return next && matched.some(value => value.id === next) ? matched.filter(value => value.id === next) : matched
}
