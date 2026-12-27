import React, { useEffect, useRef, useState } from 'react'
import {
  MapPin,
  ChevronDown,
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
export function Score({ s, status, last }) {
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
      className={'panel score' + (impact ? ' impact' + last.outcome : '')}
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
// Keep the spoken call short enough for the simulator's 2.5 second cadence.
function deliveryCall(item) {
  const surname = item.batter.split(' ').at(-1)
  if (item.wicket) return 'Wicket! ' + surname + ' is out.'
  if (!item.legal) return labels[item.outcome] + '.'
  return surname + ', ' + labels[item.outcome].toLowerCase() + '.'
}

// The match owns playback. Tabs only render the control.
export function useMatchVoice(data, live) {
  const [on, toggle] = useState(false)
  const [error, fail] = useState(false)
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
    const call = item && item.seq > current.seq ? deliveryCall(item) : ''
    if (item) current.seq = item.seq
    current.finishing = Boolean(result)
    const margin =
      result && result.replace(/\b1 (runs|wickets)\b/, (_, unit) => '1 ' + unit.slice(0, -1))
    const speech = new SpeechSynthesisUtterance(result ? (call + ' ' + margin + '.').trim() : call)
    speech.lang = 'en-IN'
    speech.rate = 1.12
    function finish() {
      if (session.current !== current) return
      session.current = null
      toggle(false)
    }
    if (result) speech.onend = finish
    speech.onerror = (e) => {
      if (session.current !== current) return
      if (!['canceled', 'interrupted'].includes(e.error)) fail(true)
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
      title={
        error
          ? 'Speech unavailable. Check your browser voice settings.'
          : on
            ? 'Stop listening'
            : 'Read every ball aloud'
      }
      onClick={() => {
        fail(false)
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
export function Feed({ data, rewind, voice }) {
  const [filter, setFilter] = useState('All balls'),
    [count, show] = useState(15)
  const rows = data.balls
    .filter(
      (b) =>
        b.cycle === data.state.cycle &&
        (filter === 'All balls' || (filter === 'Wickets' ? b.wicket : [4, 6].includes(b.outcome))),
    )
    .reverse()
  return (
    <div>
      <div className="feedHead">
        <h2>Ball-by-ball</h2>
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
      {!rows.length && <p className="empty">No {filter.toLowerCase()} yet this match.</p>}
      <ol className="feed">
        {rows.slice(0, count).map((b) => (
          <li key={b.seq}>
            {(b.overEnd || b.inningsEnd) && (
              <div className="end">
                <b>{b.inningsEnd ? 'End of innings' : 'End of over ' + b.over}</b>
                <span>{b.overRuns} runs</span>
                <b>
                  {b.team} {b.score.runs}/{b.score.wickets}
                </b>
              </div>
            )}
            <div className="delivery">
              <span className="num">{b.label}</span>
              <Ball value={b.outcome} />
              <div className="copy">
                <h3>
                  {b.bowler} to {b.batter},{' '}
                  <span className={'text' + b.outcome}>{labels[b.outcome]}</span>
                </h3>
                <p>{b.commentary}</p>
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
      {count < rows.length && (
        <button className="more" onClick={() => show(count + 18)}>
          Earlier balls <ChevronDown size={16} />
        </button>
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
