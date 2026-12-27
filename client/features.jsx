import React, { useState, useEffect, useRef, useMemo } from 'react'
import {
  Award,
  ChartSpline,
  ChevronRight,
  Maximize2,
  Minimize2,
  Settings2,
  Share2,
  Sparkles,
  Trophy,
  Users,
  Radio,
  Vibrate,
  Languages,
} from 'lucide-react'
import { Modal } from './fans'
import { forecast, milestone, partnership, resultStats } from './metrics'
import { Pulse } from './rewind'

export function usePreferences() {
  const [prefs, set] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('matchPrefs')) || {}
    } catch {
      return {}
    }
  })
  function update(change) {
    const next = { ...prefs, ...change }
    set(next)
    try {
      localStorage.setItem('matchPrefs', JSON.stringify(next))
    } catch {}
  }
  return [prefs, update]
}

export function Settings({ prefs, update, close }) {
  return (
    <Modal title="Match settings" close={close}>
      <div className="stack options">
        <div className="row">
          <span>
            <Languages size={18} /> Commentary
          </span>
          <select
            aria-label="Commentary language"
            value={prefs.language || 'en'}
            onChange={(e) => update({ language: e.target.value })}
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी</option>
          </select>
        </div>
        <p>
          Applies to ball descriptions and Listen. Spoken Hindi requires a Hindi voice on your device.
        </p>
        <label className="row">
          <span>
            <Vibrate size={18} /> Vibrate on wickets
          </span>
          <input
            type="checkbox"
            disabled={!navigator.vibrate}
            checked={!!prefs.vibrate}
            onChange={(e) => {
              update({ vibrate: e.target.checked })
              navigator.vibrate(e.target.checked ? 60 : 0)
            }}
          />
        </label>
        <p>
          {navigator.vibrate
            ? 'Only while this match is open and visible.'
            : 'Vibration is unavailable in this browser.'}
        </p>
      </div>
    </Modal>
  )
}

export function StickyScore({ state, live }) {
  const [show, set] = useState(false)
  useEffect(() => {
    const score = document.querySelector('.score')
    if (!score || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(([entry]) => set(entry.boundingClientRect.bottom <= 0))
    observer.observe(score)
    return () => observer.disconnect()
  }, [])
  const c = state.cards.at(-1)
  return (
    show && (
      <button
        className="miniScore"
        aria-label="Return to scoreboard"
        onClick={() => window.scrollTo(0, 0)}
      >
        <Radio size={15} />
        {live ? 'Live' : 'Saved'}
        <b>
          {c.team.slice(0, 3).toUpperCase()} {c.runs}/{c.wickets}
        </b>
        <span>{c.overs} ov</span>
        <span>
          {state.innings === 2 ? 'Target ' + (state.cards[0].runs + 1) : 'CRR ' + c.runRate.toFixed(2)}
        </span>
      </button>
    )
  )
}

function Split({ stand }) {
  const [a, b] = stand.pair
  return (
    <div className="standSplit">
      <div className="row">
        {[a, b].map((p) => (
          <span key={p.name}>
            {p.name}
            <b>
              {p.runs} ({p.balls})
            </b>
          </span>
        ))}
      </div>
      <div className="splitLine" aria-hidden="true">
        <i style={{ width: (a.runs / (stand.runs || 1)) * 100 + '%' }} />
        <i style={{ width: (b.runs / (stand.runs || 1)) * 100 + '%' }} />
      </div>
      <small>
        {stand.runs} runs from {stand.legal} balls · Extras {stand.extras}
      </small>
    </div>
  )
}

function Odds({ odds }) {
  const percent = (n) => (n === 100 ? '>99%' : n === 0 ? '<1%' : n + '%')
  return (
    <span className="odds">
      <span>IND {percent(odds.ind)}</span>
      <span className="splitLine">
        <i style={{ width: odds.ind + '%' }} />
        <i style={{ width: odds.aus + '%' }} />
      </span>
      <span>AUS {percent(odds.aus)}</span>
    </span>
  )
}

function Numbers({ data, odds, stand, rewind, close }) {
  const chase = data.state.innings === 2
  return (
    <Modal title="Match analysis" close={close}>
      <div className="numbers">
        {stand && (
          <>
            <h3>Current partnership</h3>
            <Split stand={stand} />
          </>
        )}
        <h3>{chase ? 'Estimated win probability' : 'Projected first innings'}</h3>
        {chase ? <Odds odds={odds} /> : <strong>{odds.projection} runs</strong>}
        <p>
          {chase ? 'Tie ' + odds.tie + '%. ' : ''}Estimate from 1,000 simulated finishes using the demo’s
          scoring odds, remaining wickets and balls. Each outcome is independent of player form.
        </p>
        <Pulse
          data={data}
          rewind={(seq) => {
            close()
            rewind(seq)
          }}
        />
      </div>
    </Modal>
  )
}

export function MatchTools({ data, open, focused, toggle, rewind }) {
  const { state, balls, insight } = data
  const c = state.cards.at(-1)
  const [expanded, expand] = useState(false)
  const [sharing, share] = useState(false)
  const odds = useMemo(() => forecast(state), [state.seq])
  const stand = useMemo(
    () =>
      c.ended
        ? null
        : partnership(
            c,
            balls.filter((b) => b.cycle === state.cycle && b.innings === state.innings),
          ),
    [state.seq],
  )
  const last = balls.at(-1)
  const mark = milestone(last, c)
  const valid = insight?.cycle === state.cycle && insight.innings === state.innings
  const note =
    mark ||
    (valid
      ? insight.text
      : c.bestOver
        ? 'Most productive over so far: ' + c.bestOver.runs + ' runs in over ' + c.bestOver.over + '.'
        : 'The opening over is in progress.')
  return (
    <>
      <div className="matchTools">
        <button
          className="standPeek"
          aria-label="Partnership and match analysis"
          onClick={() => expand(true)}
        >
          <Users size={16} />
          <span>Partnership</span>
          <b>{stand ? stand.runs + ' (' + stand.legal + ')' : '—'}</b>
          {stand && (
            <span className="splitLine">
              <i style={{ width: (100 * stand.pair[0].runs) / (stand.runs || 1) + '%' }} />
              <i style={{ width: (100 * stand.pair[1].runs) / (stand.runs || 1) + '%' }} />
            </span>
          )}
        </button>
        <button
          className="forecastPeek"
          aria-label="Open forecast and charts"
          onClick={() => expand(true)}
        >
          <ChartSpline size={17} />
          {state.innings === 1 ? (
            <span>
              Projected <b>{odds.projection}</b>
            </span>
          ) : (
            <>
              <span>Win est.</span>
              <Odds odds={odds} />
            </>
          )}
          <ChevronRight size={15} />
        </button>
        <div className="toolButtons">
          <button
            className="icon"
            title="Share scorecard"
            aria-label="Share scorecard"
            onClick={() => share(state)}
          >
            <Share2 size={17} />
          </button>
          <button
            className="icon"
            title={focused ? 'Exit focus mode' : 'Focus mode'}
            aria-label="Focus mode"
            aria-pressed={focused}
            onClick={toggle}
          >
            {focused ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
          <button
            className="icon"
            title="Match settings"
            aria-label="Match settings"
            onClick={() => open('settings')}
          >
            <Settings2 size={18} />
          </button>
        </div>
      </div>
      <div className={'insight' + (mark ? ' milestone' : '')} role="status">
        {mark ? <Award size={18} /> : <Sparkles size={16} />}
        <strong>{mark ? 'Milestone' : valid && insight.ai ? 'AI insight' : 'Match insight'}</strong>
        <span>{note}</span>
      </div>
      {expanded && (
        <Numbers data={data} odds={odds} stand={stand} rewind={rewind} close={() => expand(false)} />
      )}
      {sharing && <ScoreShare state={sharing} close={() => share(false)} />}
    </>
  )
}

function ShareButton({ state }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function exportCard() {
    setBusy(true)
    setMessage('')
    try {
      const { scoreImage } = await import('./share')
      const file = await scoreImage(state)
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: 'Krikbuzz Live', files: [file] })
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(file)
        a.download = file.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 15000)
        setMessage('Scorecard saved as PNG.')
      }
    } catch (e) {
      if (e.name !== 'AbortError') setMessage('Could not share the scorecard. Please try again online.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button className="small" disabled={busy} onClick={exportCard}>
        <Share2 size={16} />
        {busy ? 'Preparing…' : 'Share image'}
      </button>
      {message && <small role="status">{message}</small>}
    </>
  )
}

function ScoreLines({ state }) {
  return (
    <div className="scoreLines">
      {['India', 'Australia'].map((team, i) => {
        const c = state.cards[i]
        return (
          <div key={team}>
            <span>{team}</span>
            <b>{c ? c.runs + '/' + c.wickets : 'Yet to bat'}</b>
            <span>{c ? c.overs + ' ov' : ''}</span>
          </div>
        )
      })}
    </div>
  )
}

function ScoreShare({ state, close }) {
  return (
    <Modal title="Share scorecard" close={close}>
      <div className="stack">
        <ScoreLines state={state} />
        <p>Share or save this score as a square PNG image.</p>
        <ShareButton state={state} />
      </div>
    </Modal>
  )
}

export function MatchReport({ data, live }) {
  const [report, show] = useState(null)
  const seen = useRef(null)
  const { state, picks, balls } = data
  useEffect(() => {
    if (!live || !state.result || seen.current === state.cycle) return
    seen.current = state.cycle
    show({ final: state, stats: resultStats(state, picks, balls.at(-1)), fan: data.user?.name })
  }, [live, state.seq])
  if (!report) return null
  const { final, stats, fan } = report
  const { star, highlights } = stats
  const close = () => show(null)
  return (
    <Modal title="Match report" close={close}>
      <div
        className={
          'report ' +
          (final.result.startsWith('Australia')
            ? 'goldWin'
            : final.result === 'Match tied'
              ? 'tied'
              : '')
        }
      >
        <div className="reportHero">
          <Trophy size={38} />
          <h3>{final.result.replace(/\b1 (runs|wickets)\b/, (_, word) => '1 ' + word.slice(0, -1))}</h3>
        </div>
        <ScoreLines state={final} />
        <div className="star">
          <Award size={24} />
          <div>
            <small>Player of the match</small>
            <strong>{star.name}</strong>
          </div>
          <b>
            {star.runs} runs · {star.wickets} wkts
          </b>
        </div>
        <small>1 point per run and 25 per wicket. Runs break ties.</small>
        <ul>
          {highlights.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {fan && (
          <p>
            Your picks · {stats.correct}/{stats.played} exact · {stats.points} pts
          </p>
        )}
        <div className="reportActions">
          <ShareButton state={final} />
          <button className="primary" onClick={close}>
            <Radio size={16} />
            Join next match
          </button>
        </div>
      </div>
    </Modal>
  )
}
