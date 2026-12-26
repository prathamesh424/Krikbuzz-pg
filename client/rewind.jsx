import React, { useEffect, useRef, useState } from 'react'
import { ChartNoAxesColumn, ChevronLeft, ChevronRight, Play, Pause, Radio, Rewind } from 'lucide-react'
import { Modal } from './fans'
import { Ball } from './match'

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

export function Pulse({ data, rewind }) {
  const { state, balls } = data
  const current = balls.filter((b) => b.cycle === state.cycle && b.innings === state.innings)
  const entries = groups(current).slice(-10)
  return (
    <section className="panel cardBody pulse">
      <div className="row">
        <h2>
          <ChartNoAxesColumn />
          Runs per over
        </h2>
        <button className="jump" onClick={() => rewind()}>
          <Rewind size={15} />
          Rewind
        </button>
      </div>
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
    </section>
  )
}

const highlight = (b) => b.wicket || b.outcome === 6 || b.outcome === 4

// The snapshot stays stable even when a new match starts behind the dialog.
export function Replay({ snapshot, close, live }) {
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
          <p>{ball.commentary}</p>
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
