import React, { useEffect, useRef, useState } from 'react'
import { ChartNoAxesColumn, ChevronLeft, ChevronRight, Play, Pause, Radio, Rewind } from 'lucide-react'
import { Modal } from './fans'
import { Ball } from './match'
import { hindi } from './language'

function groups(balls) {
  const byOver = new Map()
  for (const ball of balls) {
    if (!byOver.has(ball.over))
      byOver.set(ball.over, { over: ball.over, first: ball.seq, wickets: 0, runs: 0 })
    const entry = byOver.get(ball.over)
    entry.runs = ball.overRuns
    if (ball.wicket) entry.wickets++
  }
  return [...byOver.values()]
}

function Chart({ entries, active, choose }) {
  const max = Math.max(8, ...entries.map((e) => e.runs))
  return (
    <div className="overChart" role="group" aria-label="Runs by over">
      {entries.map((e) => (
        <button
          key={e.over}
          onClick={() => choose(e.first)}
          aria-pressed={active === e.over}
          aria-label={'Replay over ' + e.over + ', ' + e.runs + ' runs, ' + e.wickets + ' wickets'}
        >
          <span className="rail">
            <span className="bar" style={{ height: (e.runs / max) * 76 + '%' }}>
              <strong>{e.runs}</strong>
              {e.wickets > 0 && <i />}
            </span>
          </span>
          <small>{e.over}</small>
        </button>
      ))}
    </div>
  )
}

function Trends({ balls, mode, target, rewind }) {
  const points = (side) =>
    balls.filter((b) => b.innings === side && (b.overEnd || b.inningsEnd || b === balls.at(-1)))
  const chase = mode === 'Rates'
  const first = points(1),
    second = points(2)
  const line = (list, label, value, color) => ({
    label,
    color,
    values: list.map((b) => ({ b, value: value(b) })).filter((p) => p.value != null),
  })
  const lines = chase
    ? [
        line(second, 'Current', (b) => b.score.runRate, 'var(--color-accent)'),
        line(
          second,
          'Required',
          (b) => (b.inningsEnd ? null : ((target - b.score.runs) * 6) / (120 - b.score.legalBalls)),
          'var(--gold)',
        ),
      ]
    : [
        line(first, 'India', (b) => b.score.runs, 'var(--blue)'),
        line(second, 'Australia', (b) => b.score.runs, 'var(--gold)'),
      ]
  const n = Math.max(5, ...lines.flatMap((l) => l.values.map((p) => p.b.over)))
  const max = Math.max(1, ...lines.flatMap((l) => l.values.map((p) => p.value)))
  const x = (b) => 10 + ((b.over - 1) * 300) / (n - 1)
  const y = (v) => 100 - (88 * v) / max
  const wickets = new Set(balls.filter((b) => b.wicket).map((b) => b.innings + '-' + b.over))
  return (
    <>
      <div className="curve">
        <svg viewBox="0 0 320 120" preserveAspectRatio="none" aria-hidden="true">
          {[12, 56, 100].map((h) => (
            <path key={h} stroke="var(--stroke)" strokeDasharray="3 4" d={'M10 ' + h + 'H310'} />
          ))}
          {lines.map(({ values, color, label }) => (
            <g key={label} fill={color}>
              <polyline
                stroke={color}
                strokeWidth="2"
                fill="none"
                points={values.map((p) => x(p.b) + ',' + y(p.value)).join(' ')}
              />
              {values.map(({ b, value }) => (
                <circle
                  key={b.seq}
                  cx={x(b)}
                  cy={y(value)}
                  r="3"
                  fill={wickets.has(b.innings + '-' + b.over) ? 'var(--red)' : color}
                />
              ))}
            </g>
          ))}
          {[1, Math.ceil(n / 2), n].map((v) => (
            <text
              key={v}
              x={10 + ((v - 1) * 300) / (n - 1)}
              y="118"
              textAnchor="middle"
              fontSize="11"
              fill="var(--sub)"
            >
              {v}
            </text>
          ))}
        </svg>
        {lines.map(({ values, label }, i) =>
          values.map(({ b, value }) => {
            const desc =
              label +
              ' · Over ' +
              b.over +
              ' · ' +
              (chase ? value.toFixed(2) + ' runs/over' : value + ' runs')
            const other = lines[1 - i].values.find((p) => p.b.over === b.over)
            // Divide the hit area at the midpoint when the two series meet.
            const gap = other ? y(value) - y(other.value) : 16
            const direction = Math.sign(gap) || (i ? 1 : -1)
            const offset = direction * Math.max(0, (15 - Math.abs(gap)) / 2)
            return (
              <button
                key={label + b.seq}
                aria-label={'Replay ' + desc}
                title={desc}
                style={{ left: x(b) / 3.2 + '%', top: (y(value) + offset) / 1.2 + '%' }}
                onClick={() => rewind(b.seq)}
              />
            )
          }),
        )}
      </div>
      <div className="row chartKey">
        {lines.map(({ label, color, values }) => (
          <span key={label}>
            <i style={{ background: color }} />
            {label} {values.at(-1)?.value.toFixed(chase ? 2 : 0) ?? '—'}
          </span>
        ))}
        <span>
          <i />
          Wicket
        </span>
      </div>
    </>
  )
}

export function Pulse({ data, rewind }) {
  const { state, balls } = data
  const [mode, change] = useState('Runs per over')
  const view = state.innings === 1 && mode === 'Rates' ? 'Runs per over' : mode
  const current = balls.filter((b) => b.cycle === state.cycle && b.innings === state.innings)
  const entries = groups(current).slice(-10)
  return (
    <section className="panel cardBody pulse">
      <div className="row">
        <h2 className="chartMode">
          <ChartNoAxesColumn />
          <select aria-label="Chart view" value={view} onChange={(e) => change(e.target.value)}>
            <option>Runs per over</option>
            <option>Score trends</option>
            <option value="Rates" disabled={state.innings === 1}>
              Run rates
            </option>
          </select>
        </h2>
        <button className="jump" onClick={() => rewind()}>
          <Rewind size={15} />
          Rewind
        </button>
      </div>
      {view !== 'Runs per over' ? (
        <Trends
          mode={view}
          balls={balls.filter((b) => b.cycle === state.cycle)}
          target={state.cards[0].runs + 1}
          rewind={rewind}
        />
      ) : (
        <>
          {entries.length ? (
            <Chart entries={entries} choose={rewind} active={entries.at(-1).over} />
          ) : (
            <p className="empty">Waiting for the first delivery.</p>
          )}
          <div className="row chartKey">
            <span>Tap an over to replay</span>
            <span>
              <i />
              Wicket
            </span>
          </div>
        </>
      )}
    </section>
  )
}

const highlight = (b) => b.wicket || b.outcome === 6 || b.outcome === 4

// The snapshot stays stable even when a new match starts behind the dialog.
export function Replay({ snapshot, close, live, language }) {
  const { balls, start } = snapshot
  const [seq, seek] = useState(start)
  const [only, select] = useState(false)
  const [playing, play] = useState(false)
  const timeline = useRef(null)
  const ball = balls.find((b) => b.seq === seq)
  const innings = balls.filter((b) => b.innings === ball.innings)
  const moments = innings.filter(highlight)
  const list = only ? moments : innings
  const idx = list.findIndex((b) => b.seq === seq)
  const ended = idx === list.length - 1
  const entries = groups(innings)
  const over = innings.filter((b) => b.over === ball.over)
  useEffect(() => {
    const rail = timeline.current
    const current = rail.querySelector('[aria-pressed="true"]')
    if (!current) return
    const offset = current.getBoundingClientRect().left - rail.getBoundingClientRect().left
    if (offset < 0 || offset + current.offsetWidth > rail.clientWidth) {
      rail.scrollLeft += offset - (rail.clientWidth - current.offsetWidth) / 2
    }
  }, [ball.innings, ball.over])
  useEffect(() => {
    if (!playing) return
    if (ended) {
      play(false)
      return
    }
    const id = setTimeout(() => seek(list[idx + 1].seq), 2100)
    return () => clearTimeout(id)
  }, [playing, seq, only, ended])
  function pick(id) {
    play(false)
    select(false)
    seek(id)
  }
  return (
    <Modal title="Match rewind" close={close}>
      <div className="review">
        <div className="row">
          <div className="segmented">
            {[1, 2].map((i) => {
              const first = balls.find((b) => b.innings === i)
              return (
                first && (
                  <button key={i} aria-pressed={ball.innings === i} onClick={() => pick(first.seq)}>
                    {first.team}
                  </button>
                )
              )
            })}
          </div>
          <button
            className="small"
            aria-pressed={only}
            disabled={!moments.length}
            onClick={() => {
              play(false)
              if (!only) seek(moments[0].seq)
              select(!only)
            }}
          >
            Highlights only
          </button>
        </div>
        <div className="chartScroll" ref={timeline}>
          <Chart entries={entries} active={ball.over} choose={pick} />
        </div>
        <div className="row">
          <strong>Over {ball.over}</strong>
          <div className="ballPicker">
            {over.map((b) => (
              <button
                key={b.seq}
                aria-pressed={b.seq === seq}
                onClick={() => pick(b.seq)}
                aria-label={'Delivery ' + b.label + ', ' + b.outcome}
              >
                <Ball value={b.outcome} />
              </button>
            ))}
          </div>
        </div>
        <div className="replayMoment" key={ball.seq}>
          <div className="row">
            <b>
              {ball.team} {ball.score.runs}/{ball.score.wickets}
            </b>
            <span>{ball.score.overs} ov</span>
          </div>
          <h3>
            {ball.bowler} to {ball.batter}
          </h3>
          <p lang={language === 'hi' ? 'hi' : 'en'}>
            {language === 'hi' ? hindi(ball) : ball.commentary}
          </p>
        </div>
        <input
          type="range"
          aria-label="Replay position"
          value={idx}
          min={0}
          max={list.length - 1}
          onChange={(e) => {
            play(false)
            seek(list[Number(e.target.value)].seq)
          }}
        />
        <div className="row transport">
          <div className="row">
            <button
              className="icon"
              disabled={!idx}
              aria-label="Previous delivery"
              onClick={() => {
                play(false)
                seek(list[idx - 1].seq)
              }}
            >
              <ChevronLeft />
            </button>
            <button
              className="icon play"
              aria-label={playing ? 'Pause replay' : 'Play replay'}
              onClick={() => {
                if (!playing && ended) seek(list[0].seq)
                play(!playing)
              }}
            >
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <button
              className="icon"
              disabled={ended}
              aria-label="Next delivery"
              onClick={() => {
                play(false)
                seek(list[idx + 1].seq)
              }}
            >
              <ChevronRight />
            </button>
          </div>
          <button className="primary" onClick={close}>
            <Radio size={17} />
            {live ? 'Back to live' : 'Back to score'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
