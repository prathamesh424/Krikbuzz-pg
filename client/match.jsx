import React, { useEffect, useRef, useState } from 'react'
import {
  MapPin,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Radio,
  SlidersHorizontal,
  AudioLines,
  MessageCircle,
  Sparkles,
  Table2,
  RotateCcw,
  Headphones,
  Volume2,
} from 'lucide-react'
import india from 'flag-icons/flags/4x3/in.svg'
import australia from 'flag-icons/flags/4x3/au.svg'
import { overs, rate } from '../server/cricket'
import { hindi, spokenResult } from './language'

export function Ball({ value }) {
  return (
    <span
      className={'ball b' + value}
      aria-label={
        value === 'W'
          ? 'Wicket'
          : value === 'Wd'
            ? 'Wide'
            : value === 'Nb'
              ? 'No-ball'
              : value === undefined
                ? 'Upcoming delivery'
                : value + ' runs'
      }
    >
      {value}
    </span>
  )
}
function SportIcon({ bat }) {
  return bat ? (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    >
      <path d="m3 16 10-10 5 5L8 21q-2 1-5-5ZM15 8l6-6m-1 0 2 2" />
      <circle cx="18.5" cy="18.5" r="2.6" />
    </svg>
  ) : (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M4 17Q14 13 16 4M8 21Q18 17 20 7" />
    </svg>
  )
}
export function Score({ s, status, last, children }) {
  const c = s.cards.at(-1),
    a = c.batters[c.striker],
    b = c.batters[c.partner],
    bowler = c.bowlers[Math.floor(Math.max(0, c.legalBalls - (c.ended ? 1 : 0)) / 6) % 5]
  const recent = c.overBalls.length ? c.overBalls : c.lastOver
  const remaining = 120 - c.legalBalls,
    need = s.cards[0].runs + 1 - c.runs
  const chasing = s.innings === 2
  const recentRuns = recent.reduce((sum, v) => sum + (typeof v === 'number' ? v : v === 'W' ? 0 : 1), 0)
  const activeTeam = s.innings - 1
  const impact = last && last.seq === s.seq && (last.wicket || [4, 6].includes(last.outcome))
  return (
    <section
      aria-label="Live scoreboard"
      className={'panel score innings' + s.innings + (impact ? ' impact' + last.outcome : '')}
    >
      <div className="art">
        <h1 className="visually-hidden">India vs Australia</h1>
        <div className="meta">
          <span className={'status ' + (status === 'Live' ? 'live' : '')} role="status">
            {status === 'Live' && <i />}
            {status}
          </span>
          <b>T20I</b>
          <span className="line" />
          <span className="venue">
            <MapPin size={14} /> Wankhede Stadium<span>, Mumbai</span>
          </span>
        </div>
        <div className="teams" aria-live="polite" aria-atomic="true">
          {['India', 'Australia'].map((name, idx) => {
            const card = s.cards[idx]
            const active = idx === activeTeam
            return (
              <React.Fragment key={name}>
                {idx === 1 && (
                  <div className="versus" aria-hidden="true">
                    vs
                  </div>
                )}
                <div className={'team team' + idx + (active ? ' active' : '')}>
                  <div className="nation">
                    <img src={idx ? australia : india} alt="" />
                    <strong>
                      <span>{name}</span>
                      <span>{idx ? 'AUS' : 'IND'}</span>
                    </strong>
                  </div>
                  {card ? (
                    <>
                      <b key={card.runs + '-' + card.wickets} className="bigscore">
                        {card.runs}
                        <span>/</span>
                        {card.wickets}
                      </b>
                      <div className="overs">
                        {card.overs} <span>ov</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <b className="bigscore dash" aria-hidden="true">
                        &minus;
                      </b>
                      <div className="overs">Yet to bat</div>
                    </>
                  )}
                </div>
              </React.Fragment>
            )
          })}
        </div>
        <div className="stats">
          {s.result ? (
            <strong>{s.result}</strong>
          ) : (
            <>
              <span>
                <abbr title="Current run rate">CRR</abbr> <b>{c.runRate.toFixed(2)}</b>
              </span>
              <span className="line" />
              <strong>
                {chasing
                  ? 'Australia need ' + need + ' off ' + remaining + ' balls'
                  : c.ended
                    ? 'Innings break'
                    : 'India elected to bat'}
              </strong>
              <span className="line" />
              {chasing ? (
                <span>
                  <abbr title="Required run rate">RRR</abbr> <b>{rate(need, remaining).toFixed(2)}</b>
                </span>
              ) : (
                <span>
                  {c.ended ? 'Target' : 'Balls left'} <b>{c.ended ? c.runs + 1 : remaining}</b>
                </span>
              )}
            </>
          )}
        </div>
      </div>
      <div className="strip">
        <div className="players">
          <div className="stripTitle">
            <SportIcon bat />
            Batting
          </div>
          <div className="pair">
            {[a, b].map((p, i) => (
              <div className="player" key={p.name}>
                <span>
                  {p.name}
                  {!i && !c.ended && <em>*</em>}
                </span>
                <b>
                  {p.runs} <small>({p.balls})</small>
                </b>
              </div>
            ))}
          </div>
        </div>
        <div className="bowler">
          <div className="stripTitle">
            <SportIcon />
            Bowling
          </div>
          <div className="player">
            <span>{bowler.name}</span>
            <b>
              {bowler.wickets}-{bowler.runs} <small>({overs(bowler.balls)})</small>
            </b>
          </div>
        </div>
        <div className="recent">
          <div className="stripTitle">
            {c.overBalls.length ? 'This over' : 'Last over'}
            <b>
              {recentRuns} {recentRuns === 1 ? 'run' : 'runs'}
            </b>
          </div>
          <div>
            {recent.map((v, i) => (
              <Ball key={s.seq - recent.length + i} value={v} />
            ))}
            {c.overBalls.length > 0 &&
              Array.from({ length: 6 - (c.legalBalls % 6) }, (_, i) => <Ball key={'x' + i} />)}
          </div>
        </div>
      </div>
      {children}
    </section>
  )
}
export const tabs = [
  ['commentary', 'Commentary', AudioLines],
  ['scorecard', 'Scorecard', Table2],
  ['chat', 'Fan chat', MessageCircle],
  ['ask', 'Ask the match', Sparkles],
]
export function Tabs({ tab }) {
  return (
    <nav className="tabs" aria-label="Match views">
      {tabs.map(([id, label, Icon]) => (
        <a key={id} href={'#' + id} aria-current={id === tab ? 'page' : undefined}>
          <Icon size={18} />
          {label}
        </a>
      ))}
    </nav>
  )
}
const labels = {
  0: 'No run',
  1: '1 run',
  2: '2 runs',
  3: '3 runs',
  4: 'FOUR',
  6: 'SIX',
  W: 'OUT',
  Wd: 'Wide',
  Nb: 'No-ball',
}
// Keep the spoken call short enough for the simulator's 2.4 second cadence.
function deliveryCall(item) {
  const surname = item.batter.split(' ').at(-1)
  if (item.wicket) return 'Wicket! ' + surname + ' is out.'
  if (!item.legal) return labels[item.outcome] + '.'
  return surname + ', ' + labels[item.outcome].toLowerCase() + '.'
}

// The match owns playback. Tabs only render the control.
export function useMatchVoice(data, live, language) {
  const [on, toggle] = useState(false)
  const [error, fail] = useState('')
  const session = useRef(null)
  const synth = window.speechSynthesis

  function stop() {
    session.current = null
    toggle(false)
    synth.cancel()
  }

  function update() {
    const current = session.current
    if (!current || current.finishing || !data) return
    const { state, balls } = data
    const ball = balls.at(-1)
    const final = balls.find((b) => b.cycle === current.cycle && b.result)
    const result = final?.result || (state.cycle === current.cycle && state.result)
    if (!result && state.cycle !== current.cycle) return stop()
    if (!result && (!live || !ball || ball.cycle !== current.cycle || ball.seq <= current.seq)) return
    const item = result ? final : ball
    const hi = language === 'hi'
    const voices = hi ? (synth.getVoices?.() ?? []) : []
    const hindiVoice = voices.find((voice) => /^hi-IN$/i.test(voice.lang)) ||
      voices.find((voice) => /^hi(?:[-_]|$)/i.test(voice.lang))
    if (hi && voices.length && !hindiVoice) {
      stop()
      fail('Hindi voice unavailable. Add a Hindi text-to-speech voice in your device settings and try again.')
      return
    }
    const call = item && item.seq > current.seq ? (hi ? hindi(item, true) : deliveryCall(item)) : ''
    if (item) current.seq = item.seq
    current.finishing = Boolean(result)
    const margin =
      result && result.replace(/\b1 (runs|wickets)\b/, (_, unit) => '1 ' + unit.slice(0, -1))
    const speech = new SpeechSynthesisUtterance(
      result ? (call + ' ' + (hi ? spokenResult(result) : margin + '.')).trim() : call,
    )
    speech.lang = hi ? 'hi-IN' : 'en-IN'
    if (hindiVoice) speech.voice = hindiVoice
    speech.rate = 1.12
    function finish() {
      if (session.current !== current) return
      session.current = null
      toggle(false)
    }
    if (result) speech.onend = finish
    speech.onerror = (e) => {
      if (session.current !== current) return
      if (!['canceled', 'interrupted'].includes(e.error)) {
        fail('Speech unavailable. Check your browser voice settings.')
      }
      if (result) finish()
    }
    if (synth.pending) synth.cancel()
    synth.speak(speech)
  }

  useEffect(() => {
    update()
  }, [data?.balls.at(-1)?.seq, data?.state.cycle, data?.state.result, live])
  useEffect(
    () => () => {
      if (session.current) {
        session.current = null
        synth.cancel()
      }
    },
    [],
  )
  if (!synth || !window.SpeechSynthesisUtterance) return { on: false, control: null }
  const control = (
    <button
      className="listen"
      disabled={!on && (!live || !data || Boolean(data.state.result))}
      aria-label="Listen to live deliveries"
      aria-pressed={on}
      aria-description={error || undefined}
      title={error || (on ? 'Stop listening' : 'Read every ball aloud')}
      onClick={() => {
        fail('')
        if (on) return stop()
        session.current = { cycle: data.state.cycle, seq: -1, finishing: false }
        toggle(true)
        update()
      }}
    >
      {on ? <Volume2 size={16} /> : <Headphones size={16} />}
      {error ? 'No voice' : on ? 'Listening' : 'Listen'}
    </button>
  )
  return { on, control }
}
function groupOvers(data) {
  const groups = []
  for (const ball of data.balls) {
    if (ball.cycle !== data.state.cycle) continue
    const id = [ball.cycle, ball.innings, ball.over].join('-')
    if (groups.at(-1)?.id !== id)
      groups.push({ id, balls: [], code: ball.team.slice(0, 3).toUpperCase() })
    const group = groups.at(-1)
    group.balls.push(ball)
    group.last = ball
  }
  return groups
}

function OverHistory({ overs, selected, choose }) {
  const track = useRef(null)
  const [edges, setEdges] = useState({ start: true, end: true })
  useEffect(() => {
    const strip = track.current
    function measure() {
      const { scrollLeft, clientWidth, scrollWidth } = strip
      setEdges({ start: scrollLeft <= 1, end: scrollLeft + clientWidth >= scrollWidth - 1 })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(strip)
    strip.addEventListener('scroll', measure)
    measure()
    return () => {
      observer.disconnect()
      strip.removeEventListener('scroll', measure)
    }
  }, [overs[0]?.id, overs.length])
  function move(direction) {
    const strip = track.current
    // Align arrow clicks to a card without browser re-snapping on every new over.
    const start = strip.firstElementChild.offsetLeft
    const offsets = Array.from(strip.children, (card) => card.offsetLeft - start)
    const target =
      direction > 0
        ? (offsets.find((x) => x > strip.scrollLeft + 1) ?? strip.scrollWidth)
        : (offsets.reverse().find((x) => x < strip.scrollLeft - 1) ?? 0)
    strip.scrollTo({ left: target })
  }
  return (
    <section className="overHistory" aria-label="Previous overs">
      <div className="historyHead">
        <h3>Previous overs</h3>
        {(!edges.start || !edges.end) && (
          <>
            <button
              className="icon"
              aria-label="Newer overs"
              disabled={edges.start}
              onClick={() => move(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="icon"
              aria-label="Older overs"
              disabled={edges.end}
              onClick={() => move(1)}
            >
              <ChevronRight size={18} />
            </button>
          </>
        )}
      </div>
      <div className="historyTrack" ref={track}>
        {overs.map(({ id, code, last, balls }) => {
          const runs = last.overRuns + (last.overRuns === 1 ? ' run' : ' runs')
          return (
            <button
              key={id}
              aria-pressed={selected === id}
              aria-label={
                last.team +
                ' over ' +
                last.over +
                ', ' +
                runs +
                ', ' +
                balls.map((b) => labels[b.outcome]).join(', ')
              }
              onClick={() => choose(id)}
            >
              <span className="overCaption">
                <span>
                  {code} · Over {last.over}
                </span>
                <b>{runs}</b>
              </span>
              <span className="overBalls">
                {balls.map((b) => (
                  <Ball key={b.seq} value={b.outcome} />
                ))}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function Feed({ data, rewind, voice, language }) {
  const [filter, setFilter] = useState('All balls')
  const [selection, select] = useState(null)
  const head = useRef(null)
  const overs = groupOvers(data)
  const current = overs.pop()
  const previous = overs.reverse()
  const pinned = previous.find((o) => o.id === selection)
  const active = pinned || current
  const last = active?.last
  // Keep five deliveries mounted across an over change. Pinned overs
  // include every delivery even when there were extras.
  const source = pinned ? pinned.balls : data.balls.filter((b) => b.cycle === data.state.cycle)
  const matches = source.filter(
    (b) => filter === 'All balls' || (filter === 'Wickets' ? b.wicket : [4, 6].includes(b.outcome)),
  )
  const rows = (pinned ? matches : matches.slice(-6)).reverse()
  const heading = pinned
    ? 'Over ' + last.over
    : filter === 'All balls' && rows.length === 6
      ? 'Last 6 balls'
      : 'Recent'
  function choose(id) {
    select(id)
    if (head.current.getBoundingClientRect().top < 0) head.current.scrollIntoView({ block: 'start' })
  }
  return (
    <div>
      <div className="feedHead" ref={head}>
        <h2>{heading}</h2>
        {voice}
        <label className="filter">
          <SlidersHorizontal size={15} />
          {filter}
          <ChevronDown size={15} />
          <select
            aria-label="Filter commentary"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {['All balls', 'Boundaries', 'Wickets'].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
      </div>
      {last && (
        <div className="end">
          <b>
            {active.code} {last.score.runs}/{last.score.wickets}
          </b>
          <span className={pinned ? undefined : 'liveOverRuns'}>
            {!pinned && 'Over ' + last.over + ' · '}
            {last.overRuns} {last.overRuns === 1 ? 'run' : 'runs'}
          </span>
          {pinned ? (
            <button onClick={() => choose(null)}>
              <Radio size={16} />
              Back to live
            </button>
          ) : (
            <b className="overStatus">
              {last.inningsEnd ? 'End of innings' : last.overEnd ? 'Over complete' : last.bowler}
            </b>
          )}
        </div>
      )}
      {!rows.length && (
        <p className="empty">
          {last
            ? 'No ' + filter.toLowerCase() + (pinned ? ' in this over.' : ' yet this match.')
            : 'Waiting for the first delivery.'}
        </p>
      )}
      <ol className="feed">
        {rows.map((b) => (
          <li key={b.seq}>
            <div className="delivery">
              <span className="num">
                {b.label}
                {b.innings !== last.innings && <small>{b.team.slice(0, 3).toUpperCase()}</small>}
              </span>
              <Ball value={b.outcome} />
              <div className="copy">
                <h3>
                  {b.bowler} to {b.batter},{' '}
                  <span className={'text' + b.outcome}>{labels[b.outcome]}</span>
                </h3>
                <p lang={language === 'hi' ? 'hi' : 'en'}>
                  {language === 'hi' ? hindi(b) : b.commentary}
                </p>
              </div>
              <button
                className="icon replayBall"
                title="Replay this ball"
                aria-label={'Replay ball ' + b.label + ' for ' + b.team}
                onClick={() => rewind(b.seq)}
              >
                <RotateCcw size={16} />
              </button>
            </div>
          </li>
        ))}
      </ol>
      {previous.length > 0 && (
        <OverHistory key={data.state.cycle} overs={previous} selected={pinned?.id} choose={choose} />
      )}
    </div>
  )
}
export function Scorecard({ data }) {
  const { cards, cycle } = data.state
  const [choice, choose] = useState(null)
  const idx = choice ?? cards.length - 1
  const c = cards[idx] || cards[0]
  const summary =
    data.summaries.find((x) => x.cycle === cycle && x.innings === idx + 1) ||
    data.summaries.find((x) => x.cycle === cycle - 1 && x.innings === 2)
  return (
    <div className="cardBody">
      <div className="row">
        <h2>Scorecard</h2>
        <div className="row">
          {cards.map((card, i) => (
            <button className="small" key={i} aria-pressed={idx === i} onClick={() => choose(i)}>
              {card.team}
            </button>
          ))}
        </div>
      </div>
      <table>
        <caption className="visually-hidden">Batting</caption>
        <thead>
          <tr>
            {['Batter', 'R', 'B', '4s', '6s', 'SR'].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {c.batters
            .filter((b, i) => i < Math.min(11, c.wickets + 2))
            .map((b) => (
              <tr key={b.name}>
                <td>
                  {b.name}
                  <small>{b.out ? 'Out' : 'Not out'}</small>
                </td>
                <td>{b.runs}</td>
                <td>{b.balls}</td>
                <td>{b.fours}</td>
                <td>{b.sixes}</td>
                <td>{b.balls ? ((b.runs * 100) / b.balls).toFixed(1) : '–'}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <div className="row total">
        <span>Extras {c.extras}</span>
        <strong>
          Total {c.runs}/{c.wickets} ({c.overs} ov)
        </strong>
      </div>
      <table>
        <caption className="visually-hidden">Bowling</caption>
        <thead>
          <tr>
            {['Bowler', 'O', 'R', 'W', 'Econ'].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {c.bowlers
            .filter((b) => b.balls || b.runs)
            .map((b) => (
              <tr key={b.name}>
                <td>{b.name}</td>
                <td>{overs(b.balls)}</td>
                <td>{b.runs}</td>
                <td>{b.wickets}</td>
                <td>{rate(b.runs, b.balls).toFixed(2)}</td>
              </tr>
            ))}
        </tbody>
      </table>
      {summary && (
        <>
          <h3>{summary.cycle === cycle ? 'Innings highlights' : 'Australia’s previous innings'}</h3>
          <ul>
            {summary.items.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
