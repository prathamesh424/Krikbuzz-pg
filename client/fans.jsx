import React, { useState, useEffect, useRef } from 'react'
import {
  Trophy,
  Target,
  LockKeyhole,
  CircleHelp,
  Check,
  Send,
  Mic,
  MessageCircle,
  Sparkles,
  X,
  LogOut,
  Bell,
  ChevronRight,
  Flame,
  Crown,
  Award,
} from 'lucide-react'
import { api } from './live'
import { buckets, predictionWindow } from '../server/cricket'
export function Modal({ title, close, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section className="cardBody">
        <div className="row">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  )
}
export function Account({ mode, open, user, refresh }) {
  const [error, setError] = useState(''),
    [busy, wait] = useState(false)
  const signup = mode === 'signup'
  async function submit(e) {
    e.preventDefault()
    wait(true)
    setError('')
    try {
      if (user) {
        await api('/api/auth/logout', {})
        localStorage.removeItem('token')
      } else {
        const result = await api('/api/auth/' + mode, Object.fromEntries(new FormData(e.currentTarget)))
        localStorage.token = result.token
      }
      await refresh()
      open('')
    } catch (err) {
      setError(err.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title={user ? user.name : signup ? 'Create your account' : 'Log in'} close={() => open('')}>
      <form className="stack" onSubmit={submit}>
        {user ? (
          <p>{user.email}</p>
        ) : (
          <>
            {signup && (
              <label>
                Name
                <input required name="name" autoComplete="name" maxLength={48} />
              </label>
            )}
            <label>
              Email
              <input name="email" required autoComplete="email" type="email" />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                autoComplete={signup ? 'new-password' : 'current-password'}
                required
                minLength={6}
                placeholder="At least 6 characters"
              />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? (
            'Please wait…'
          ) : user ? (
            <>
              <LogOut size={16} />
              Log out
            </>
          ) : signup ? (
            'Sign up'
          ) : (
            'Log in'
          )}
        </button>
        {!user && (
          <button
            type="button"
            onClick={() => {
              setError('')
              open(signup ? 'login' : 'signup')
            }}
          >
            {signup ? 'Already registered? Log in' : 'New here? Sign up'}
          </button>
        )}
      </form>
    </Modal>
  )
}
function matchesPushKey(subscription, key) {
  const bytes = new Uint8Array(subscription?.options?.applicationServerKey ?? [])
  const encoded = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
  return encoded.replace(/=+$/, '') === key
}

export function Alerts({ close, publicKey }) {
  const [active, activate] = useState(false),
    [busy, wait] = useState('checking'),
    [error, fail] = useState('')
  const worker = useRef(null)
  const supported =
    window.isSecureContext && !!window.PushManager && !!navigator.serviceWorker && !!window.Notification

  useEffect(() => {
    if (!supported || !publicKey) return
    let cancelled = false
    wait('checking')
    fail('')
    const timer = setTimeout(() => {
      if (!cancelled)
        fail('Notification setup is taking longer than expected. Reload the page if it stays here.')
    }, 8000)

    async function check() {
      try {
        const registration = await navigator.serviceWorker.ready
        if (cancelled) return
        worker.current = registration
        clearTimeout(timer)
        const sub = await registration.pushManager.getSubscription()
        const enabled = matchesPushKey(sub, publicKey) && Notification.permission === 'granted'
        // Refresh the server record in case the browser subscribed before a redeploy.
        if (enabled) await api('/push', sub.toJSON())
        if (!cancelled) {
          activate(enabled)
          fail('')
        }
      } catch {
        if (!cancelled) {
          activate(false)
          fail('Could not check your wicket alerts. Try enabling them again.')
        }
      } finally {
        clearTimeout(timer)
        if (!cancelled) wait('')
      }
    }

    check()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [publicKey, supported])

  async function toggle() {
    if (!worker.current || busy) return
    wait(active ? 'disabling' : 'enabling')
    fail('')
    let subTimer
    try {
      const { pushManager } = worker.current
      if (!active && (await Notification.requestPermission()) !== 'granted') {
        fail('Allow notifications for this site in your browser, then try again.')
        return
      }

      let sub = await pushManager.getSubscription()
      if (sub && (active || !matchesPushKey(sub, publicKey))) {
        await sub.unsubscribe()
        // The browser subscription is already off, even if the server is temporarily unavailable.
        void api('/push', { endpoint: sub.endpoint, remove: true }).catch(() => {})
        sub = null
      }

      if (active) {
        activate(false)
        return
      }

      if (!sub) {
        const key = atob(publicKey.replace(/-/g, '+').replace(/_/g, '/'))
        try {
          const request = pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: Uint8Array.from(key, (char) => char.charCodeAt(0)),
          })
          // Prevent a stalled browser push service (e.g., blocked FCM) from hanging the button forever.
          request.catch(() => {})
          sub = await Promise.race([
            request,
            new Promise((_, reject) => {
              subTimer = setTimeout(() => reject(new Error('PUSH_TIMEOUT')), 12000)
            }),
          ])
        } catch (err) {
          if (err.message === 'PUSH_TIMEOUT') {
            fail(
              'Your browser’s push service took too long to respond. Check your connection or try another browser.',
            )
          } else if (err.name === 'NotAllowedError') {
            fail('Allow notifications for this site and use a regular browser window, then try again.')
          } else if (await navigator.brave?.isBrave?.().catch(() => false)) {
            fail(
              'In Brave, open Settings → Privacy and security, turn on “Use Google services for push messaging,” then relaunch Brave and try again.',
            )
          } else {
            fail('Your browser could not reach its push service. Try again in a regular browser window.')
          }
          return
        }
      }
      await api('/push', sub.toJSON())
      activate(true)
    } catch {
      fail('Could not update wicket alerts. Please try again.')
    } finally {
      clearTimeout(subTimer)
      wait('')
    }
  }

  return (
    <Modal title="Wicket alerts" close={close}>
      <div className="stack">
        <p>Get a notification when a wicket falls, even when this tab is closed.</p>
        {!supported ? (
          <p role="alert">Use a browser that supports push notifications in a secure window.</p>
        ) : (
          <>
            {error && <p role="alert">{error}</p>}
            <button
              className="primary"
              disabled={!!busy || !publicKey || !worker.current}
              onClick={toggle}
            >
              <Bell size={16} />
              {!publicKey || busy === 'checking'
                ? 'Checking…'
                : busy === 'enabling'
                  ? 'Enabling…'
                  : busy === 'disabling'
                    ? 'Turning off…'
                    : active
                      ? 'Turn off alerts'
                      : 'Enable wicket alerts'}
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
function Record({ profile, leaderboard, user }) {
  const [expanded, expand] = useState(false)
  const p = profile || {}
  const accuracy = p.played ? Math.round((p.correct / p.played) * 100) + '%' : '—'
  const position = leaderboard.findIndex((entry) => entry.id === user.id)
  const rank = position >= 0 ? position + 1 : p.rank
  const badges = [
    [Flame, 'Hot Streak', '3 exact picks in a row', p.best >= 3],
    [Target, 'Cricket Expert', '10 exact picks', p.correct >= 10],
    [Crown, 'Table Topper', 'Lead after settlement', p.led],
    [Award, 'Centurion', '100 points', p.points >= 100],
  ]
  return (
    <>
      <button
        className="personal"
        onClick={() => expand(true)}
        aria-label="View prediction achievements"
      >
        <span>
          <Flame size={15} />
          {p.streak || 0} streak
        </span>
        <span>{accuracy} exact</span>
        <span>
          {rank ? '#' + rank : 'Unranked'} <ChevronRight size={15} />
        </span>
      </button>
      {expanded && (
        <Modal title="Your predictions" close={() => expand(false)}>
          <div className="stack awards">
            <p>
              {p.points || 0} pts · {p.correct || 0} of {p.played || 0} exact · Best streak {p.best || 0}
            </p>
            {badges.map(([Icon, name, description, earned]) => (
              <div key={name} className={'badge' + (earned ? ' earned' : '')}>
                <Icon />
                <div>
                  <strong>{name}</strong>
                  <small>{description}</small>
                </div>
                {earned ? <Check aria-label="Earned" /> : <LockKeyhole aria-label="Locked" />}
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
export function Predict({ data, open, refresh, live }) {
  const [pick, select] = useState(''),
    [help, toggle] = useState(false),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const next = predictionWindow(data.state)
  useEffect(() => {
    select('')
    fail('')
  }, [next.cycle, next.innings, next.over])
  const found = data.picks.find(
    (p) => p.cycle === next.cycle && p.innings === next.innings && p.over === next.over,
  )
  const previous = data.picks.find((p) => p.points != null)
  const choice = found?.bucket || pick
  async function submit() {
    if (!choice) return fail('Select a run range first.')
    if (!data.user) return open('login')
    wait(true)
    try {
      await api('/predictions', { ...next, bucket: choice })
      await refresh()
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="panel cardBody predict">
      <img className="seam" src="/seam.webp" alt="" />
      <div className="row">
        <h2>
          <Target />
          Predict the over
        </h2>
        <button
          className="icon help"
          aria-expanded={help}
          onClick={() => toggle(!help)}
          aria-label="How scoring works"
        >
          <CircleHelp size={18} />
        </button>
      </div>
      {help && (
        <p className="note">
          Lock one pick before the first delivery. Earn 10 points for a correct pick, 3 for a
          neighbouring range, or 0 otherwise. Extras count.
        </p>
      )}
      <p className="question">
        How many runs in <b>over {next.over}</b>
        {next.innings !== data.state.innings
          ? ' for ' + (next.innings === 2 ? 'Australia' : 'India')
          : ''}
        ?
      </p>
      <div className="choices" role="group" aria-label="Predicted runs">
        {buckets.map((b) => (
          <button
            key={b}
            disabled={!!found || busy}
            aria-pressed={choice === b}
            onClick={() => {
              select(b)
              fail('')
            }}
          >
            {b.replace('-', '–')}
          </button>
        ))}
      </div>
      <button className="primary" onClick={submit} disabled={busy || !!found || !live}>
        {found ? (
          <>
            <Check size={18} />
            Prediction locked
          </>
        ) : (
          <>
            <LockKeyhole size={16} />
            {live ? (busy ? 'Locking…' : 'Lock prediction') : 'Waiting for live score'}
          </>
        )}
      </button>
      {error && <p role="alert">{error}</p>}
      {data.user && <Record user={data.user} profile={data.profile} leaderboard={data.leaderboard} />}
      {previous && (
        <p className="note">
          Over {previous.over} earned you {previous.points} points.
        </p>
      )}
    </section>
  )
}
export function Board({ data, full = false }) {
  return (
    <section className={'panel cardBody board ' + (full ? 'full' : '')}>
      <div className="row">
        <h2>
          <Trophy />
          Leaderboard
        </h2>
        {!full && (
          <a href="#leaderboard">
            View all
            <ChevronRight size={15} />
          </a>
        )}
      </div>
      {!data.leaderboard.length ? (
        <p className="empty">No predictions yet. Lock a pick to join the leaderboard.</p>
      ) : (
        <ol>
          {data.leaderboard.slice(0, full ? 100 : 3).map((u, i) => (
            <li key={u.id}>
              <span className="rank">{i + 1}</span>
              <span className="avatar">{u.name[0]}</span>
              <b>
                {u.name}
                {u.id === data.user?.id ? ' (you)' : ''}
              </b>
              <strong>{u.points} pts</strong>
            </li>
          ))}
        </ol>
      )}
      {full && <a href="#commentary">Back to the match</a>}
    </section>
  )
}
export function Conversation({ data, ask, open, history, save, live }) {
  const [text, type] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [listening, listen] = useState(false)
  const ref = useRef(null),
    mic = useRef(null)
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
  const rows = ask ? history : data.chat
  useEffect(() => {
    const el = ref.current
    el.scrollTop = el.scrollHeight
  }, [rows.length, rows.at(-1)?.id])
  useEffect(() => () => mic.current?.abort(), [])
  function dictate() {
    if (listening) return mic.current?.stop()
    const r = (mic.current = new Speech())
    r.lang = 'en-IN'
    r.onresult = (e) => type(e.results[0][0].transcript)
    r.onend = () => listen(false)
    r.onerror = () => fail('Microphone unavailable. Type your question instead.')
    fail('')
    listen(true)
    r.start()
  }
  async function send(value) {
    if (!ask && !data.user) return open('login')
    if (!value.trim() || busy) return
    fail('')
    wait(true)
    try {
      if (ask) {
        const reply = await api('/ask', { question: value })
        save((list) => [...list, { question: value, ...reply }])
      } else await api('/chat', { text: value })
      type('')
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="cardBody conversation">
      <h2>
        {ask ? (
          <>
            <Sparkles />
            Ask the match
          </>
        ) : (
          <>
            <MessageCircle />
            Fan chat
          </>
        )}
      </h2>
      <div ref={ref} role="log" className="log" aria-label={ask ? 'Questions and answers' : 'Messages'}>
        {!rows.length && (
          <p className="empty">
            {ask
              ? 'Ask about the score, players or latest delivery.'
              : 'Start the conversation. Be the first to cheer.'}
          </p>
        )}
        {ask
          ? rows.map((r, i) => (
              <div key={i}>
                <strong>{r.question}</strong>
                <p>{r.answer}</p>
                <small>As of delivery #{r.seq}</small>
              </div>
            ))
          : rows.map((r) => (
              <div key={r.id}>
                <b>{r.name}</b>{' '}
                <small>
                  {new Date(r.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </small>
                <p>{r.text}</p>
              </div>
            ))}
      </div>
      {ask && (
        <div className="prompts">
          {['Who is the top scorer?', 'Current run rate?', 'What’s the target?'].map((q) => (
            <button key={q} onClick={() => send(q)} disabled={busy || !live}>
              {q}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          send(text)
        }}
      >
        <input
          value={text}
          onChange={(e) => type(e.target.value)}
          maxLength={ask ? 240 : 300}
          aria-label={ask ? 'Question' : 'Message'}
          placeholder={listening ? 'Listening…' : ask ? 'Ask a question…' : 'Write a message…'}
        />
        {ask && Speech && (
          <button
            type="button"
            aria-label="Voice input"
            aria-pressed={listening}
            className="icon"
            onClick={dictate}
          >
            <Mic size={19} />
          </button>
        )}
        <button className="primary" disabled={busy || !live} aria-label={ask ? 'Ask' : 'Send message'}>
          {busy ? '…' : !ask && !data.user ? 'Log in' : <Send size={17} />}
        </button>
      </form>
    </div>
  )
}
