import React, { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Radio, Trophy, Bell, UserRound, RotateCw, Target, Rewind } from 'lucide-react'
import '@fontsource-variable/manrope'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import './style.css'
import { useLive } from './live'
import { Score, Tabs, Feed, Scorecard, tabs, useMatchVoice } from './match'
import { Predict, Board, Conversation, Account, Alerts } from './fans'
import { predictionWindow } from '../server/cricket'
import { Pulse, Replay } from './rewind'

function App() {
  const { data, refresh, status, retry } = useLive()
  const [tab, change] = useState(location.hash.slice(1) || 'commentary')
  const [modal, open] = useState(''),
    [history, save] = useState([])
  const [snapshot, freeze] = useState(null)
  function rewind(seq) {
    const balls = data.balls.filter((b) => b.cycle === data.state.cycle)
    if (!balls.length) return
    const current = balls.filter((b) => b.innings === data.state.innings)
    freeze({ balls, start: seq ?? current.slice(-12)[0]?.seq ?? balls.at(-1).seq })
  }
  useEffect(() => {
    function update() {
      const current = location.hash.slice(1)
      change(current || 'commentary')
      if (['leaderboard', 'predict', 'home'].includes(current)) window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  const active = tabs.some((t) => t[0] === tab) ? tab : 'commentary'
  const ranking = tab === 'leaderboard',
    predict = tab === 'predict',
    live = status === 'Live'
  const props = { data, refresh, live, open }
  const voice = useMatchVoice(data, live)
  const panel = data && <Predict key={JSON.stringify(predictionWindow(data.state))} {...props} />
  return (
    <>
      <header>
        <div className="wrap">
          <a className="brand" href="#home">
            <img src="/mark.svg" alt="" />
            Krikbuzz<span>Live</span>
          </a>
          <nav className="mainNav" aria-label="Main">
            <a href="#home" aria-current={!ranking && !predict ? 'page' : undefined}>
              <Radio />
              Match centre
            </a>
            <a href="#predict" className="mobile" aria-current={predict ? 'page' : undefined}>
              <Target />
              Predict
            </a>
            <button onClick={() => rewind()} disabled={!data?.balls?.length}>
              <Rewind />
              Rewind
            </button>
            <a href="#leaderboard" aria-current={ranking ? 'page' : undefined}>
              <Trophy />
              Leaderboard
            </a>
          </nav>
          <button className="icon bell" aria-label="Wicket alerts" onClick={() => open('alerts')}>
            <Bell size={21} />
          </button>
          <div className="auth">
            {data?.user ? (
              <button className="profile" onClick={() => open('account')}>
                <UserRound size={17} />
                {data.user.name}
              </button>
            ) : (
              <>
                <button onClick={() => open('login')}>Log in</button>
                <button className="primary" onClick={() => open('signup')}>
                  Sign up
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {!live && status !== 'Connecting' && (
          <div className="notice" role="status">
            {data ? 'Showing the last saved score.' : 'Unable to reach the match.'}
            <button onClick={retry}>
              <RotateCw size={16} />
              Retry
            </button>
          </div>
        )}
        {!data ? (
          <div role="status" className="skeleton">
            {status === 'Connecting' ? 'Loading match…' : 'Waiting for connection…'}
          </div>
        ) : (
          <>
            <Score s={data.state} last={data.balls.at(-1)} status={status} />
            <div className="columns">
              <div className="mainColumn">
                {voice.on && (ranking || predict || active !== 'commentary') && voice.control}
                {ranking ? (
                  <Board data={data} full />
                ) : predict ? (
                  <>
                    {panel}
                    <Pulse data={data} rewind={rewind} />
                    <Board data={data} />
                    <a className="more" href="#commentary">
                      Back to the match
                    </a>
                  </>
                ) : (
                  <section className="panel views">
                    <Tabs tab={active} />
                    {active === 'commentary' ? (
                      <Feed data={data} rewind={rewind} voice={voice.control} />
                    ) : active === 'scorecard' ? (
                      <Scorecard data={data} key={data.state.cycle} />
                    ) : (
                      <Conversation
                        key={active}
                        ask={active === 'ask'}
                        history={history}
                        save={save}
                        {...props}
                      />
                    )}
                  </section>
                )}
              </div>
              {!predict && (
                <aside>
                  {panel}
                  <Pulse data={data} rewind={rewind} />
                  {!ranking && <Board data={data} />}
                </aside>
              )}
            </div>
            <footer>
              India vs Australia <span>Simulated T20I</span>
              <span>
                {data.ai === 'rules'
                  ? 'Score-based commentary'
                  : data.ai === 'local'
                    ? 'Local AI commentary'
                    : 'AI commentary'}
              </span>
            </footer>
          </>
        )}
      </main>
      {snapshot && <Replay snapshot={snapshot} close={() => freeze(null)} live={live} />}
      {modal === 'alerts' ? (
        <Alerts close={() => open('')} publicKey={data?.publicKey} />
      ) : (
        modal && <Account key={modal} mode={modal} user={data?.user} open={open} refresh={refresh} />
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
