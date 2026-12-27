export const teams = [
  {
    name: 'India',
    code: 'IND',
    players: [
      'Rohit Sharma',
      'Shubman Gill',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Rishabh Pant',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Axar Patel',
      'Kuldeep Yadav',
      'Jasprit Bumrah',
      'Arshdeep Singh',
    ],
  },
  {
    name: 'Australia',
    code: 'AUS',
    players: [
      'Travis Head',
      'David Warner',
      'Mitchell Marsh',
      'Glenn Maxwell',
      'Marcus Stoinis',
      'Tim David',
      'Matthew Wade',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood',
    ],
  },
]
export const buckets = ['0-5', '6-10', '11+']
export function points(bucket, runs) {
  const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2
  return [10, 3, 0][Math.abs(buckets.indexOf(bucket) - actual)]
}
export const overs = (n) => Math.floor(n / 6) + '.' + (n % 6)
export const rate = (runs, n) => (n ? +((runs * 6) / n).toFixed(2) : 0)

function innings(index) {
  return {
    team: teams[index].name,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    extras: 0,
    striker: 0,
    partner: 1,
    overRuns: 0,
    overBalls: [],
    lastOver: [],
    ended: false,
    batters: teams[index].players.map((name) => ({
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
    })),
    bowlers: teams[1 - index].players
      .slice(-5)
      .reverse()
      .map((name) => ({ name, runs: 0, wickets: 0, balls: 0 })),
    bestOver: null,
  }
}
export const initial = (cycle = 1, seq = 0) => ({
  cycle,
  seq,
  innings: 1,
  cards: [innings(0)],
  result: null,
})
export function predictionWindow(s) {
  const card = s.cards.at(-1)
  if (card.ended || (card.legalBalls >= 114 && card.overBalls.length)) {
    return { cycle: s.cycle + (s.innings === 2 ? 1 : 0), innings: 3 - s.innings, over: 1 }
  }
  return {
    cycle: s.cycle,
    innings: s.innings,
    over: Math.floor(card.legalBalls / 6) + (card.overBalls.length ? 2 : 1),
  }
}

const draws = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3, 4, 4, 4, 6, 6, 'W', 'Wd', 'Nb']
export { draws }
export function deliver(s, outcome = draws[Math.floor(Math.random() * draws.length)], ts = Date.now()) {
  if (s.result) Object.assign(s, initial(s.cycle + 1, s.seq))
  if (s.cards.at(-1).ended) {
    s.innings = 2
    s.cards.push(innings(1))
  }
  const c = s.cards.at(-1)
  const over = Math.floor(c.legalBalls / 6) + 1
  const ball = (c.legalBalls % 6) + 1
  const batter = c.batters[c.striker]
  const bowler = c.bowlers[(over - 1) % 5]
  const legal = outcome !== 'Wd' && outcome !== 'Nb'
  const wicket = outcome === 'W'
  const runs = legal ? Number(outcome) || 0 : 1
  if (legal) {
    c.legalBalls++
    bowler.balls++
    batter.balls++
    batter.runs += runs
    if (runs === 4) batter.fours++
    if (runs === 6) batter.sixes++
    if (wicket) {
      batter.out = true
      c.wickets++
      bowler.wickets++
      if (c.wickets < 10) c.striker = c.wickets + 1
    }
    if (runs % 2) [c.striker, c.partner] = [c.partner, c.striker]
  } else c.extras++
  c.runs += runs
  bowler.runs += runs
  c.overRuns += runs
  c.overs = overs(c.legalBalls)
  c.runRate = rate(c.runs, c.legalBalls)
  c.overBalls.push(outcome)
  const overEnd = legal && ball === 6
  const chased = s.innings === 2 && c.runs > s.cards[0].runs
  c.ended = c.wickets === 10 || c.legalBalls === 120 || chased
  if (s.innings === 2 && c.ended) {
    const margin = s.cards[0].runs - c.runs
    s.result = chased
      ? 'Australia won by ' + (10 - c.wickets) + ' wickets'
      : margin
        ? 'India won by ' + margin + ' runs'
        : 'Match tied'
  }
  const event = {
    type: 'ball',
    matchId: 'demo',
    cycle: s.cycle,
    seq: ++s.seq,
    ts,
    innings: s.innings,
    over,
    ball,
    label: over - 1 + '.' + ball,
    team: c.team,
    batter: batter.name,
    bowler: bowler.name,
    runs,
    wicket,
    legal,
    outcome,
    overEnd,
    overRuns: c.overRuns,
    inningsEnd: c.ended,
    // Replay can cross into the next match before the client sees a state snapshot.
    ...(s.result ? { result: s.result } : {}),
    score: {
      runs: c.runs,
      wickets: c.wickets,
      overs: c.overs,
      legalBalls: c.legalBalls,
      runRate: c.runRate,
    },
  }
  if (overEnd || c.ended) {
    if (!c.bestOver || c.overRuns > c.bestOver.runs) c.bestOver = { over, runs: c.overRuns }
    c.lastOver = c.overBalls
    c.overBalls = []
    c.overRuns = 0
    if (overEnd) [c.striker, c.partner] = [c.partner, c.striker]
  }
  return event
}
