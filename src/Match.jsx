import { api } from './live'
import React, { useState, useEffect } from 'react'
import { ChartColumn, Radio, ChevronDown } from 'lucide-react'
import { rate, overs } from '../server/game.js'
import { Flag, Stadium } from './Art'
export function Badge({ kind }) {
  return <span className={'badge k' + kind}>{kind}</span>
}
export function Score({ balls, connected }) {
  const b = balls.at(-1),
    s = b.state,
    c = s.cards[s.innings - 1]
  return (
    <section className="hero" data-seq={b.seq}>
      <Stadium />
      <div className="relative">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="flex items-center gap-3">
            <span className="live">{connected ? '● LIVE' : 'SAVED'}</span>T20 •
            Match {s.round}
          </span>
          <span>Simulated demo</span>
        </div>
        <div className="teams">
          {s.cards.map((a, i) => (
            <div key={i}>
              <div className="flex gap-3 items-center justify-center font-bold">
                <Flag i={i} />
                {a.team}
              </div>
              {i === 1 && s.innings === 1 ? (
                <div className="waiting">Yet to bat</div>
              ) : (
                <div className="score">
                  {a.runs}/{a.wickets} <small>({overs(a.legal)})</small>
                </div>
              )}
            </div>
          ))}
          <span className="vs">VS</span>
        </div>
        <div className="text-center font-semibold text-sm text-emerald-300">
          {s.result ||
            (s.innings === 1
              ? c.done
                ? 'Innings break'
                : 'India batting first'
              : 'Australia need ' +
                (1 + s.cards[0].runs - c.runs) +
                ' from ' +
                (120 - c.legal) +
                ' balls')}
        </div>
      </div>
      <div className="strip">
        <span>
          CRR <b>{c.rate}</b>
        </span>
        <span>
          Extras <b>{c.extras}</b>
        </span>
        <div className="flex gap-1 items-center flex-wrap">
          <span className="mr-1">Over {b.over}</span>
          {balls
            .filter(
              (x) =>
                x.round === s.round &&
                x.innings === s.innings &&
                x.over === b.over,
            )
            .map((x) => (
              <Badge key={x.seq} kind={x.kind} />
            ))}
        </div>
      </div>
    </section>
  )
}
function Table({ headers, rows }) {
  return (
    <table>
      <thead>
        <tr>
          {headers.split(' ').map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, ...rest]) => (
          <tr key={name}>
            <td>{name}</td>
            {rest.map((n, i) => (
              <td key={i}>{n}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
function Stats({ c, full }) {
  const active = (i) => !c.done && [c.strike, c.other].includes(i)
  const batting = c.bat.flatMap((p, i) => {
    if (full || c.done) {
      if (!p.b && !p.out && i > c.wickets + 1) return []
    } else if (!active(i)) return []
    const star = full || c.done ? !p.out : i === c.strike
    return [
      [
        p.name + (star ? ' *' : ''),
        p.r,
        p.b,
        p.fours,
        p.sixes,
        p.b ? ((100 * p.r) / p.b).toFixed(1) : '–',
      ],
    ]
  })
  return (
    <>
      <Table headers="Batting R B 4s 6s SR" rows={batting} />
      <Table
        headers="Bowling O R W Econ"
        rows={c.bowl
          .filter((p, i) =>
            full || c.done ? p.b || p.r : i === (c.totals.length - 1) % 5,
          )
          .map((p) => [p.name, overs(p.b), p.r, p.w, rate(p.r, p.b)])}
      />
    </>
  )
}
function Highlights() {
  const [data, set] = useState(null)
  useEffect(() => {
    api('/highlights')
      .then(set)
      .catch(() => set({ lines: [] }))
  }, [])
  if (!data?.lines.length) return null
  return (
    <div className="p-5 bg-emerald-50">
      <h3>
        {data.team} recap <small>{data.source}</small>
      </h3>
      <ul className="list-disc pl-5 mt-2">
        {data.lines.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </div>
  )
}
export function Match({ balls }) {
  const [tab, show] = useState('Overview'),
    [limit, more] = useState(12)
  const s = balls.at(-1).state,
    c = s.cards[s.innings - 1]
  const recent = balls.filter((b) => b.round === s.round).reverse()
  return (
    <>
      <section>
        <div className="tabs">
          {['Overview', 'Scorecard', 'Commentary'].map((x) => (
            <button key={x} aria-pressed={tab === x} onClick={() => show(x)}>
              {x}
            </button>
          ))}
        </div>
        {s.cards[0].done && <Highlights key={s.round + '-' + !!s.result} />}
        {tab === 'Overview' && (
          <>
            <Stats c={c} />
            <div className="p-5">
              <h3>
                <ChartColumn />
                Runs by over
              </h3>
              <div className="chart">
                {Array.from({ length: 20 }, (_, i) => (
                  <div key={i}>
                    <b
                      style={{
                        height:
                          ((c.totals[i] || 0) * 65) /
                            Math.max(12, ...c.totals) +
                          'px',
                      }}
                    >
                      {c.totals[i] != null && (
                        <span className="relative -top-2">{c.totals[i]}</span>
                      )}
                    </b>
                    {i + 1}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
        {tab === 'Scorecard' &&
          s.cards.slice(0, s.innings).map((a) => (
            <div key={a.team}>
              <h3 className="p-4">
                {a.team} · {a.runs}/{a.wickets} · {a.extras} extras
              </h3>
              <Stats c={a} full />
            </div>
          ))}
        {tab === 'Commentary' && (
          <Feed recent={recent} limit={limit} more={more} />
        )}
      </section>
      {tab === 'Overview' && (
        <section>
          <Feed recent={recent} limit={4} />
          <button
            className="link p-4"
            onClick={() => {
              show('Commentary')
              document.querySelector('.tabs').scrollIntoView()
            }}
          >
            All commentary ↓
          </button>
        </section>
      )}
    </>
  )
}
function Feed({ recent, limit, more }) {
  return (
    <>
      <h3 className="p-5">
        <Radio />
        Ball by ball
      </h3>
      {recent.slice(0, limit).map((b) => (
        <div className="ball" key={b.seq}>
          <b>{b.number}</b>
          <Badge kind={b.kind} />
          <div>
            {b.line || b.bowler + ' to ' + b.batter + ' · ' + b.runs + ' runs'}
            <small className="block">
              {b.state.cards[b.innings - 1].team} ·{' '}
              {b.source || 'Delivery data'}
            </small>
          </div>
        </div>
      ))}
      {more && limit < recent.length && (
        <button className="link flex p-4" onClick={() => more(limit + 20)}>
          Earlier balls <ChevronDown />
        </button>
      )}
    </>
  )
}
