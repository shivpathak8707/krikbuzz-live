import { DeviceControls, Voice, Playback } from './Bonuses'
import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Zap,
  Trophy,
  Send,
  MessagesSquare,
  Sparkles,
  X,
  Target,
  LogOut,
  Radio,
  LockKeyhole,
} from 'lucide-react'
import { api, useLive } from './live'
import { Score, Match } from './Match'
import { buckets, next } from '../server/game.js'
import './style.css'
function Login({ close, done }) {
  const [signup, set] = useState(false),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const dialog = useRef()
  useEffect(() => {
    dialog.current.showModal()
  }, [])
  async function submit(e) {
    e.preventDefault()
    wait(true)
    try {
      const data = await api(
        'auth/' + (signup ? 'signup' : 'login'),
        Object.fromEntries(new FormData(e.target)),
      )
      sessionStorage.token = data.token
      sessionStorage.user = JSON.stringify(data.user)
      done(data.user)
      close()
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <dialog ref={dialog} onCancel={close}>
      <form onSubmit={submit} className="grid gap-4">
        <h2>
          {signup ? 'Join Krikbuzz' : 'Sign in'}
          <button
            type="button"
            className="float-right"
            aria-label="Close"
            onClick={close}
          >
            <X />
          </button>
        </h2>
        {signup && (
          <input
            required
            name="name"
            aria-label="Display name"
            placeholder="Display name"
            maxLength="32"
          />
        )}
        <input
          required
          name="email"
          type="email"
          aria-label="Email"
          placeholder="Email"
        />
        <input
          required
          name="password"
          type="password"
          aria-label="Password"
          placeholder="Password (8+ characters)"
          minLength="8"
        />
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="primary">
          {busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
        </button>
        <button
          className="link"
          type="button"
          onClick={() => {
            set(!signup)
            fail('')
          }}
        >
          {signup
            ? 'Already registered? Sign in'
            : 'New fan? Create an account'}
        </button>
      </form>
    </dialog>
  )
}
function Predict({ target, requireUser, user, revision }) {
  const [choice, pick] = useState(''),
    [list, update] = useState([]),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  useEffect(() => {
    if (!user) return update([])
    let active = true
    api('/predictions')
      .then((d) => {
        if (active) update(d.predictions)
      })
      .catch((e) => fail(e.message))
    return () => {
      active = false
    }
  }, [user, revision])
  const key = JSON.stringify(target)
  useEffect(() => {
    pick('')
    fail('')
  }, [key])
  const saved = list.find(
    (p) =>
      p.round === target?.round &&
      p.innings === target.innings &&
      p.over === target.over,
  )
  async function lock() {
    if (!requireUser()) return
    wait(true)
    try {
      const { prediction } = await api('/predictions', {
        ...target,
        bucket: choice,
      })
      update((old) => [prediction, ...old])
      fail('')
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  const last = list.find((p) => p.points !== null)
  return (
    <section className="p-5 predict">
      <h3>
        <Target />
        Predict the over<span className="pill">+10 pts</span>
      </h3>
      {target ? (
        <>
          <p>
            How many runs in <b>over {target.over}</b>?
          </p>
          <div className="flex gap-2">
            {buckets.map((b) => (
              <button
                key={b}
                aria-pressed={(saved?.bucket || choice) === b}
                disabled={!!saved || busy}
                className="bucket"
                onClick={() => pick(b)}
              >
                {b}
              </button>
            ))}
          </div>
          <button
            onClick={lock}
            disabled={!!saved || busy || !choice}
            className="primary mt-4"
          >
            <LockKeyhole />
            {saved ? 'Prediction locked' : busy ? 'Saving…' : 'Lock prediction'}
          </button>
        </>
      ) : (
        <p>Predictions reopen next innings.</p>
      )}
      <small className="block text-center mt-3">
        {last
          ? 'Last prediction · +' + last.points + ' pts'
          : 'Exact bucket +10 · Adjacent +3'}
      </small>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
function Board({ revision }) {
  const [rows, set] = useState(),
    [error, fail] = useState('')
  useEffect(() => {
    let active = true
    api('/leaderboard')
      .then((d) => {
        if (active) {
          set(d.leaderboard)
          fail('')
        }
      })
      .catch((e) => fail(e.message))
    return () => {
      active = false
    }
  }, [revision])
  return (
    <section id="leaders" className="p-5">
      <h3>
        <Trophy />
        Leaderboard<small className="ml-auto">All rounds</small>
      </h3>
      <div className="max-h-64 overflow-auto mt-3">
        {error ||
          (!rows ? (
            'Loading…'
          ) : rows.length ? (
            rows.map((r, i) => (
              <div key={r._id} className="flex gap-4 py-2">
                <b>#{i + 1}</b>
                <span className="truncate">{r.name}</span>
                <b className="ml-auto whitespace-nowrap">{r.points} pts</b>
              </div>
            ))
          ) : (
            <p>Scores appear after a predicted over ends.</p>
          ))}
      </div>
    </section>
  )
}
function Lounge({ messages, requireUser }) {
  const [ask, switchTab] = useState(false),
    [input, type] = useState(''),
    [error, fail] = useState(''),
    [answers, add] = useState([]),
    [busy, wait] = useState(false)
  const box = useRef()
  useEffect(() => {
    box.current.scrollTop = box.current.scrollHeight
  }, [ask, messages, answers])
  async function submit(text) {
    if (!requireUser()) return
    wait(true)
    fail('')
    try {
      if (ask) {
        const { answer } = await api('/ask', { question: text })
        add([...answers, { text, answer }])
      } else await api('/chat', { text })
      type('')
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section id="lounge">
      <div className="tabs">
        <button
          aria-pressed={!ask}
          onClick={() => {
            switchTab(false)
            fail('')
            type('')
          }}
        >
          <MessagesSquare />
          Fan chat
        </button>
        <button
          aria-pressed={ask}
          onClick={() => {
            switchTab(true)
            fail('')
            type('')
          }}
        >
          <Sparkles />
          Ask the Match
        </button>
      </div>
      <div className="room" ref={box} role="log">
        {ask ? (
          answers.length ? (
            answers.map((a, i) => (
              <div key={i}>
                <b>{a.text}</b>
                <p>{a.answer}</p>
                <Playback answer={a.answer} />
              </div>
            ))
          ) : (
            <>
              <p>Ask about this innings</p>
              {['Who is the top scorer?', 'What is the run rate?'].map((q) => (
                <button
                  key={q}
                  className="link block my-2"
                  onClick={() => submit(q)}
                >
                  {q}
                </button>
              ))}
            </>
          )
        ) : messages.length ? (
          messages.map((m) => (
            <div key={m._id}>
              <b>{m.name}</b> {m.text}
            </div>
          ))
        ) : (
          <div className="text-center m-auto">
            <MessagesSquare className="mx-auto mb-2" />
            No messages yet<p>Start the conversation.</p>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="px-4">
          {error}
        </p>
      )}
      <form
        className="flex gap-2 p-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit(input)
        }}
      >
        {ask && (
          <Voice
            submit={submit}
            type={type}
            fail={fail}
            requireUser={requireUser}
            busy={busy}
          />
        )}
        <input
          aria-label={ask ? 'Question' : 'Chat message'}
          required
          disabled={busy}
          maxLength={ask ? 240 : 280}
          placeholder={ask ? 'Ask a question…' : 'Write a message…'}
          value={input}
          onChange={(e) => type(e.target.value)}
        />
        <button
          className="send"
          disabled={busy || !input.trim()}
          aria-label="Send"
        >
          <Send />
        </button>
      </form>
    </section>
  )
}
function App() {
  const { balls, status, messages, revision } = useLive()
  const [user, set] = useState(JSON.parse(sessionStorage.user || 'null')),
    [modal, open] = useState(false)
  function logout() {
    delete sessionStorage.token
    delete sessionStorage.user
    set(null)
  }
  useEffect(() => {
    const expired = () => {
      logout()
      open(true)
    }
    window.addEventListener('expired', expired)
    return () => window.removeEventListener('expired', expired)
  }, [])
  function requireUser() {
    if (!user) open(true)
    return !!user
  }
  return (
    <>
      <header>
        <nav>
          <a className="brand" href="#top">
            <i>
              <Zap fill="currentColor" />
            </i>
            Krikbuzz <em>Live</em>
          </a>
          <div className="links">
            <a href="#top">
              <Radio />
              Match centre
            </a>
            <a href="#leaders">
              <Trophy />
              Leaderboard
            </a>
            <a href="#lounge">
              <MessagesSquare />
              Fan zone
            </a>
          </div>
          {user ? (
            <button className="signin" aria-label="Sign out" onClick={logout}>
              <span className="truncate max-w-24">{user.name}</span>
              <LogOut />
            </button>
          ) : (
            <button className="signin" onClick={() => open(true)}>
              Sign in
            </button>
          )}
        </nav>
      </header>
      <main>
        <div className="flex items-center justify-between mb-5">
          <h1>Match centre</h1>
          <span
            role="status"
            className={status === 'Connected' ? 'online' : ''}
          >
            ● &nbsp;{status}
          </span>
        </div>
        <DeviceControls requireUser={requireUser} />
        {status !== 'Connected' && balls.length > 0 && (
          <div className="cached">
            Cached scorecard · Last updated{' '}
            {new Date(balls.at(-1).createdAt).toLocaleString()}
          </div>
        )}
        {balls.length ? (
          <div className="layout">
            <div className="stack">
              <Score balls={balls} connected={status === 'Connected'} />
              <Match balls={balls} />
            </div>
            <aside className="stack">
              <Predict
                target={next(balls.at(-1).state)}
                user={user}
                requireUser={requireUser}
                revision={revision}
              />
              <Lounge messages={messages} requireUser={requireUser} />
              <Board revision={revision} />
            </aside>
          </div>
        ) : (
          <section className="p-8">
            {status === 'Offline'
              ? 'Offline. Connect once to save a scorecard.'
              : status === 'Reconnecting'
                ? 'Feed unavailable. Retrying…'
                : 'Loading live score…'}
          </section>
        )}
      </main>
      {modal && <Login close={() => open(false)} done={set} />}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
