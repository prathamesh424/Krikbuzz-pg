import { draws, points } from '../server/cricket.js'

// Stable random stream so everyone sees the same estimate for a given game state.
// Stop at all out or 120 legal balls. Wides and no-balls extend the simulation.
export function forecast(state) {
  const card = state.cards.at(-1)
  const target = state.cards[0].runs + 1
  const samples = 1000
  let seed = 1877,
    total = 0,
    wins = 0,
    ties = 0
  for (let n = 0; n < samples; n++) {
    let left = 120 - card.legalBalls,
      lives = 10 - card.wickets,
      score = card.runs
    while (left && lives) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const value = draws[Math.floor((seed / 4294967296) * draws.length)]
      if (value === 'Wd' || value === 'Nb') {
        score++
        continue
      }
      left--
      if (value === 'W') lives--
      else score += value
    }
    total += score
    if (score >= target) wins++
    else if (score === target - 1) ties++
  }
  const aus = Math.round((wins * 100) / samples)
  const tie = Math.min(100 - aus, Math.round((ties * 100) / samples))
  return { projection: Math.round(total / samples), aus, tie, ind: 100 - aus - tie }
}

export function partnership(card, balls) {
  const start = balls.findLastIndex((b) => b.wicket) + 1
  if (!start && balls.filter((b) => b.legal).length < card.legalBalls) return null
  const pair = [card.striker, card.partner]
    .sort((a, b) => a - b)
    .map((i) => ({ name: card.batters[i].name, runs: 0, balls: 0 }))
  let runs = 0,
    legal = 0,
    extras = 0
  for (const b of balls.slice(start)) {
    runs += b.runs
    if (!b.legal) {
      extras += b.runs
      continue
    }
    const player = pair.find((p) => p.name === b.batter)
    if (!player) return null
    player.runs += b.runs
    player.balls++
    legal++
  }
  return { runs, legal, extras, pair }
}

export function resultStats(state, picks, last) {
  const players = state.cards.flatMap((c) =>
    c.batters.map((b) => {
      const bowler = state.cards.find((x) => x !== c)?.bowlers.find((x) => x.name === b.name)
      const wickets = bowler?.wickets || 0
      return { name: b.name, runs: b.runs, wickets, score: b.runs + 25 * wickets }
    }),
  )
  const star = players.sort((a, b) => b.score - a.score || b.runs - a.runs)[0]
  const best = state.cards.filter((c) => c.bestOver).sort((a, b) => b.bestOver.runs - a.bestOver.runs)[0]
  const top = state.cards.flatMap((c) => c.batters).sort((a, b) => b.runs - a.runs)[0]
  const bowl = state.cards
    .flatMap((c) => c.bowlers)
    .filter((b) => b.balls)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
  const highlights = [
    top.name + ' scored ' + top.runs + ' off ' + top.balls + ' balls.',
    bowl?.wickets ? bowl.name + ' took ' + bowl.wickets + ' for ' + bowl.runs + '.' : 'No wickets fell.',
    best.team + ' scored ' + best.bestOver.runs + ' in over ' + best.bestOver.over + '.',
  ]
  // The final settlement notification can follow the result frame.
  const scores = picks
    .filter((p) => p.cycle === state.cycle)
    .map((p) => {
      if (p.points != null) return p.points
      return p.innings === last.innings && p.over === last.over ? points(p.bucket, last.overRuns) : null
    })
    .filter((n) => n != null)
  return {
    star,
    highlights,
    played: scores.length,
    correct: scores.filter((x) => x === 10).length,
    points: scores.reduce((n, x) => n + x, 0),
  }
}

export function milestone(ball, card) {
  if (!ball?.legal || !ball.runs) return null
  const runs = card.batters.find((p) => p.name === ball.batter)?.runs
  const mark = [100, 50].find((m) => runs >= m && runs - ball.runs < m)
  return mark ? ball.batter + ' reaches ' + mark : null
}
