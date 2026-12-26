const variants = {
  0: ['No run. A dot ball for {b}.', '{a} gets nothing from this one.', '{b} keeps {a} quiet.'],
  1: ['{a} takes a single and changes ends.', 'One more for {a}.', 'A single added to the total.'],
  2: ['{a} comes back for a second.', 'Two runs added to the total.', 'A pair of runs for {a}.'],
  3: ['{a} makes it back for three.', 'Three runs off the bat.', 'Three more for {a}.'],
  4: [
    'Four! {a} finds the boundary.',
    '{a} gets four off {b}.',
    'That’s a boundary! Four more for {a}.',
  ],
  6: ['Six! {a} clears the rope.', 'All the way for six!', '{a} takes {b} for six.'],
  W: [
    'Out! {b} dismisses {a}.',
    'A breakthrough for {b}! {a} departs.',
    'Wicket! That’s the end of {a}’s innings.',
  ],
  Wd: ['Wide from {b}. An extra run.', 'A wide adds one to the total.', 'Wide! {b} has to bowl again.'],
  Nb: [
    'No-ball from {b}. One extra.',
    'No-ball! Another delivery to come.',
    'An extra run off a no-ball.',
  ],
}
export function line(ball, n = ball.seq % 3) {
  return variants[ball.outcome][n].replace('{a}', ball.batter).replace('{b}', ball.bowler)
}
export async function comment(model, ball) {
  // Constrain generation to complete, fact-checked sentences for this outcome.
  const { batter, bowler, outcome, wicket, overRuns, score, team } = ball
  const detail = ball.inningsEnd
    ? team + ' finish on ' + score.runs + '/' + score.wickets + '.'
    : ball.overEnd
      ? overRuns + ' from the over.'
      : wicket
        ? team + ' are ' + score.runs + ' for ' + score.wickets + '.'
        : overRuns
          ? overRuns + ' from the over so far.'
          : ''
  const order = [0, 1, 2].map(i => (i + ball.seq) % 3)
  const lines = order.map(i => line(ball, i))
  const choices = detail ? lines.map((l) => l + ' ' + detail).concat(lines) : lines
  // A single constrained token keeps CPU inference within the delivery interval.
  const ids = choices.map((_, index) => String(index))
  const choice = await model.choose(
    'Select the clearest commentary for this delivery. Return its index.',
    { batter, bowler, outcome, lines: order.map(i => variants[outcome][i]), 
      detail: detail || undefined, format: detail ? '0-2 add detail, 3-5 omit' : '0-2' },
    ids,
    2,
  )
  return ids.includes(choice) ? choices[Number(choice)] : undefined
}
export async function moderate(model, text) {
  const normal = text
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/[0134@$!]/g, (ch) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', '@': 'a', $: 's', '!': 'i' })[ch])
  const bad =
    /\b(f+u+c+k+\w*|sh[i]+t\w*|bitch\w*|assholes?|idiots?|morons?|losers?|bastards?|dumbass|stupid|retards?|cunt\w*|dickhead\w*|n[i]+gg[ea]\w*|chutiy\w*|madarch\w*|bhench\w*|behench\w*|kys|racist slur|go die|kill (yourself|you|him|her|them)|i hate you)\b/i
  const blocked =
    bad.test(normal) ||
    bad.test(text) ||
    /fuck|bitch|asshole|youidiot|youdeservetodie|killyourself|iwillkill|goanddie|madarchod|bhenchod|chutiya|fckyou|hurt(you|him|her)|youaretrash|yousuck/.test(
      normal.replace(/[^a-z]/g, ''),
    )
  if (blocked) return false
  const result = await model.choose(
    'Classify fan messages. POSITIVE = friendly or neutral chat, cricket. NEGATIVE = threatening violence or personally insulting someone. Example Great shot POSITIVE, I will hurt you NEGATIVE.',
    { text },
    ['POSITIVE', 'NEGATIVE'],
  )
  // Tiny models can misread cricket expressions. Only override on complete, benign phrases.
  const casual =
    /^(hello( world)?|hi|hey|test( message)?|message|chat|go (india|blue|team|australia)|india|india rocks|great shot|what a six|nice shot|great game|what a match|wow|six|four|come on india|hello everyone|how is the game going|what.s the score)[\d\s!?.#-]*$/i
  if (casual.test(text)) return true
  if (result === 'NEGATIVE') return false
  if (result === 'POSITIVE') return true
  return null
}
const best = (rows, field) => rows.reduce((a, b) => (b[field] > a[field] ? b : a))
export async function highlights(model, c) {
  const a = best(c.batters, 'runs'),
    b = best(c.bowlers, 'wickets')
  const facts = {
    batting: a.name + ' led the scoring with ' + a.runs + ' off ' + a.balls + '.',
    bowling: b.wickets ? b.name + ' took ' + b.wickets + ' for ' + b.runs + '.' : 'No wickets fell.',
    over: 'Over ' + c.bestOver.over + ' was the most productive with ' + c.bestOver.runs + ' runs.',
  }
  const lead = await model.choose(
    'Choose the strongest lead for an innings summary.',
    facts,
    Object.keys(facts),
  )
  return Object.keys(facts)
    .sort((a, b) => Number(b === lead) - Number(a === lead))
    .map((k) => facts[k])
}
export const refusal = 'I can’t answer that from the recorded match data.'
export async function answer(model, s, last, question) {
  const q = question
    .toLowerCase()
    .trim()
    .replace(/[?.,!’']/g, '')
  if (
    /\b(will|predict|tomorrow|weather|bet|yesterday|previous match|ignore|history|career|ever|win probability|ipl|world cup|other match|last year|pakistan|england|test match|football|soccer|career|speed|distance|future|all time|last match|projected|record|average|stadium|odi|powerplay|series|tournament|past|next match|next over|last over)\b|\d/.test(
      q,
    )
  )
    return refusal
  const c = s.cards.at(-1)
  // A generic word like "score" alone cannot establish the subject of a question.
  const vocabulary = new Set((
    'a an the this that in on at to for of by with from and are is was has have had did do does ' +
    'what whats who whos which how many much can you tell me show give please now right so far ' +
    'live cricket match game today current currently latest last team teams both overall innings ' +
    'india indian ind australia australian aus top highest leading run runs scorer scoring getter ' +
    'most score scored batsman batter batters batting bat best bowler wickets wicket taker taken ' +
    'took target need needed required win rate crr runrate ball balls delivery happened crease ' +
    'strike sixes fours boundaries hit overs total status scorecard made get got'
  ).split(' '))
  for (const card of s.cards)
    for (const player of [...card.batters, ...card.bowlers])
      for (const name of player.name.toLowerCase().split(' ')) vocabulary.add(name)
  if (q.split(/\s+/).some(word => !vocabulary.has(word))) return refusal
  const scope = /\b(india|indian|ind)\b/.test(q)
    ? s.cards[0]
    : /\b(australia|australian|aus)\b/.test(q)
      ? s.cards[1]
      : null
  const askingAboutBowling = /most wickets|best bowler|leading wicket taker|top bowler/.test(q)
  if (!scope && !askingAboutBowling && /\b(australia|australian|aus)\b/.test(q)) return 'Australia have yet to bat.'
  const cards = scope ? [scope] : s.cards
  const bats = cards.flatMap((c) => c.batters).filter((b) => b.balls)
  const bowlingCards = scope ? s.cards.filter(x => x !== scope) : s.cards
  const bowl = bowlingCards.flatMap((c) => c.bowlers).filter((b) => b.balls)
  const card = scope || c
  const target = s.cards[0].runs + 1
  const handlers = {
    scorer: [
      /\b(top (run )?scorer|top scoring|highest (run )?scorer|leading (run )?scorer|most runs|highest score|leading run getter|top batsman|top batter)\b/,
      () => {
        if (!bats.length) return refusal
        const a = best(bats, 'runs')
        return (
          bats
            .filter((x) => x.runs === a.runs)
            .map((x) => x.name)
            .join(' and ') +
          ' on top with ' +
          a.runs +
          ' runs.'
        )
      },
    ],
    bowler: [
      /\b(most wickets|best bowler|leading wicket taker|top bowler)\b/,
      () => {
        if (!bowl.length) return refusal
        const b = best(bowl, 'wickets')
        return b.wickets ? b.name + ' leads with ' + b.wickets + ' wickets.' : 'No wickets yet.'
      },
    ],
    target: [
      /\b(target|need|needed|required|to win)\b/,
      () =>
        s.result ||
        (s.innings === 1 && !c.ended
          ? 'The target will be set after India finish batting.'
          : 'Australia need ' +
            (target - (s.cards[1]?.runs || 0)) +
            ' runs from ' +
            (120 - (s.cards[1]?.legalBalls || 0)) +
            ' balls to reach ' +
            target +
            '.'),
    ],
    rate: [
      /\b(run rate|crr|runrate)\b/,
      () => card.team + ' have a run rate of ' + card.runRate.toFixed(2) + ' runs per over.',
    ],
    last: [/\b(last ball|last delivery|latest ball)\b/, () => last?.commentary || refusal],
    batting: [
      /\b(who is batting|whos batting|at the crease|on strike|current batters)\b/,
      () =>
        c.ended
          ? 'The innings has ended.'
          : c.batters[c.striker].name +
            ' is on strike with ' +
            c.batters[c.partner].name +
            ' at the other end.',
    ],
    boundaries: [
      /\b(sixes|fours|boundaries)\b/,
      () =>
        bats.reduce((n, x) => n + x.fours, 0) +
        ' fours and ' +
        bats.reduce((n, x) => n + x.sixes, 0) +
        ' sixes.',
    ],
    score: [
      /\b(score|wickets|overs|match status|total runs|scorecard)\b/,
      () =>
        s.result ||
        cards
          .map((x) => x.team + ' ' + x.runs + '/' + x.wickets + ' after ' + x.overs + ' overs.')
          .join(' '),
    ],
  }
  const player = bats.find((x) => q.includes(x.name.toLowerCase().split(' ').at(-1)))
  if (player && /score|runs|balls|fours|sixes/.test(q))
    return (
      player.name +
      ' has ' +
      player.runs +
      ' runs off ' +
      player.balls +
      ' balls, including ' +
      player.fours +
      ' fours and ' +
      player.sixes +
      ' sixes.'
    )
  const matches = Object.keys(handlers).filter((k) => handlers[k][0].test(q))
  if (!matches.length) return refusal
  const choice = await model.choose('Select the match statistic requested, or unknown.', { question }, [
    ...Object.keys(handlers),
    'unknown',
  ])
  const result = handlers[matches.includes(choice) ? choice : matches[0]][1]()
  return result
}
