export const teams = ['India', 'Australia']
const lineups = [
  'A. Sharma,R. Verma,S. Iyer,V. Rao,K. Singh,D. Patel,A. Khan,R. Das,M. Ali,J. Roy,S. Kumar',
  'J. Evans,T. Smith,C. Green,M. Jones,A. Lewis,R. Hill,D. Brown,B. Ward,L. Shaw,J. Hall,S. King',
].map((s) => s.split(','))
export const buckets = ['0-5', '6-10', '11+']
export function points(bucket, runs) {
  return [10, 3, 0][
    Math.abs(buckets.indexOf(bucket) - (runs < 6 ? 0 : runs <= 10 ? 1 : 2))
  ]
}
export const overs = (n) => Math.floor(n / 6) + '.' + (n % 6)
export const rate = (runs, n) => (n ? ((6 * runs) / n).toFixed(2) : '0.00')
function innings(i) {
  return {
    team: teams[i],
    runs: 0,
    wickets: 0,
    legal: 0,
    extras: 0,
    strike: 0,
    other: 1,
    bat: lineups[i].map((name) => ({ name, r: 0, b: 0, fours: 0, sixes: 0 })),
    bowl: lineups[1 - i].slice(6).map((name) => ({ name, r: 0, b: 0, w: 0 })),
    totals: [],
  }
}
export function initial(round = 1) {
  return { round, innings: 1, cards: [innings(0), innings(1)] }
}
export function next(s) {
  const c = s.cards[s.innings - 1]
  if (s.result || c.done) return null
  const over = c.totals.length + 1
  return over <= 20 ? { round: s.round, innings: s.innings, over } : null
}
export function delivery(
  prev,
  kind = [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6, 'W', 'Wd', 'Nb'][
    Math.floor(Math.random() * 16)
  ],
) {
  let s = structuredClone(prev?.state ?? initial())
  if (s.result) s = initial(s.round + 1)
  if (s.cards[0].done) s.innings = 2
  const c = s.cards[s.innings - 1],
    index = Math.floor(c.legal / 6),
    bat = c.bat[c.strike],
    bowler = c.bowl[index % 5]
  const legal = !['Wd', 'Nb'].includes(kind),
    w = kind === 'W',
    runs = legal ? (w ? 0 : kind) : 1
  const ball = {
    seq: (prev?.seq ?? 0) + 1,
    round: s.round,
    innings: s.innings,
    over: index + 1,
    number: index + '.' + ((c.legal % 6) + 1),
    kind,
    runs,
    legal,
    batter: bat.name,
    bowler: bowler.name,
    state: s,
  }
  c.runs += runs
  bowler.r += runs
  c.totals[index] = (c.totals[index] ?? 0) + runs
  if (!legal) c.extras++
  if (kind !== 'Wd') bat.b++
  if (legal) {
    c.legal++
    bowler.b++
    bat.r += runs
    if (runs === 4) bat.fours++
    if (runs === 6) bat.sixes++
    if (w) {
      bat.out = true
      bowler.w++
      c.wickets++
      if (c.wickets < 10) c.strike = c.wickets + 1
    }
    if (runs % 2) [c.strike, c.other] = [c.other, c.strike]
    if (c.legal % 6 === 0) [c.strike, c.other] = [c.other, c.strike]
  }
  c.rate = rate(c.runs, c.legal)
  c.overs = overs(c.legal)
  c.done =
    c.legal === 120 ||
    c.wickets === 10 ||
    (s.innings === 2 && c.runs > s.cards[0].runs)
  ball.closed = c.done || (legal && c.legal % 6 === 0)
  if (c.done && s.innings === 2) {
    const diff = s.cards[0].runs - c.runs
    s.result =
      diff === 0
        ? 'Tie'
        : diff > 0
          ? 'India won by ' + diff + ' runs'
          : 'Australia won by ' + (10 - c.wickets) + ' wickets'
  }
  return ball
}
