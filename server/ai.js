import { overs, rate } from './cricket.js'

const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)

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
  const { outcome, wicket, overRuns, score, team } = ball
  const detail = ball.inningsEnd
    ? team + ' finish on ' + score.runs + '/' + score.wickets + '.'
    : ball.overEnd
      ? overRuns + ' from the over.'
      : wicket
        ? team + ' are ' + score.runs + ' for ' + score.wickets + '.'
        : overRuns
          ? overRuns + ' from the over so far.'
          : ''
  // Ask for a single editorial decision. Render all names and numbers from the ball.
  const choices = ['A', 'B', 'C']
  const choice = await model.choose(
    'Cricket commentary focus: A delivery, B over, C score.',
    { outcome, overRuns, overEnd: ball.overEnd },
    choices,
    1,
  )
  if (!choices.includes(choice)) return undefined
  const sentence = line(ball, (ball.seq + choices.indexOf(choice)) % 3)
  if (ball.inningsEnd || ball.overEnd || wicket || (choice === 'B' && detail))
    return sentence + ' ' + detail
  if (choice === 'C') return sentence + ' ' + team + ' ' + score.runs + '/' + score.wickets + '.'
  return sentence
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
  // Tiny models can misread cricket expressions. Only override on complete, benign phrases.
  const casual =
    /^(hello( world)?|hi|hey|test( message)?|message|chat|go (india|blue|team|australia)|india|india rocks|great shot|what a six|nice shot|great game|what a match|wow|six|four|come on india|hello everyone|how is the game going|what.s the score)[\d\s!?.#-]*$/i
  if (casual.test(text)) return true
  const result = await model.choose(
    'Classify cricket chat. NEGATIVE for insults or threats, POSITIVE for friendly or neutral.',
    { text },
    ['POSITIVE', 'NEGATIVE'],
  )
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
    .replace(/\bno[- ]ball(s)?\b/g, 'noball$1')
    .replace(/['’]s\b/g, 's')
    .replace(/\b(india|australia)s\b/g, '$1')
    .replace(/[?.,!’']/g, '')
    .replace(/\s+/g, ' ')
  if (
    /\b(will|predict|tomorrow|weather|bet|yesterday|previous match|ignore|history|career|ever|win probability|ipl|world cup|other match|last year|pakistan|england|test match|football|soccer|speed|distance|future|all time|last match|projected|record|average|stadium|odi|powerplay|series|tournament|past|next match|next over)\b|\d/.test(
      q,
    )
  )
    return refusal
  const c = s.cards.at(-1)
  // A generic word like "score" alone cannot establish the subject of a question.
  const vocabulary = new Set(
    (
      'a an the this that in on at to for of by with from and are is was were has have had did do does been ' +
      'what whats who whos which how many much can you tell me show give please now right so far still any ' +
      'live cricket match game today current currently latest last team teams both overall innings over overs ' +
      'india indian ind australia australian aus top highest leading run runs scorer scoring getter ' +
      'most score scored batsman batter batters batting bat striker partner facing crease ' +
      'best bowler bowlers bowling bowl bowled wickets wicket wkt wkts taker taken take took taking lose fall fell ' +
      'economy econ conceded given extras extra wide wides noball noballs ' +
      'target need needed required win won lost result tied tie rate crr runrate ' +
      'ball balls delivery happened remaining left chase chasing out dismissed ' +
      'strike sixes six fours four boundaries boundary hit total status scorecard made get got about his their'
    ).split(' '),
  )
  for (const card of s.cards)
    for (const player of [...card.batters, ...card.bowlers])
      for (const name of player.name.toLowerCase().split(' ')) vocabulary.add(name)
  if (q.split(/\s+/).some((word) => !vocabulary.has(word))) return refusal
  const mentionedIdx = /\b(india|indian|ind)\b/.test(q)
    ? 0
    : /\b(australia|australian|aus)\b/.test(q)
      ? 1
      : null
  const asksWicketCount = /\b(wickets?|wkts?)\b/.test(q) && !/\b(who|whos|which)\b/.test(q)
  const wicketsTaken =
    asksWicketCount &&
    /\b(take|took|taken|taking|bowling|by)\b/.test(q) &&
    !/\b(lost|lose|fell|fall)\b/.test(q)
  const askingAboutBowling =
    /\b(most wickets|best bowler|leading wicket taker|top bowler|who is bowling|whos bowling|current bowler|bowling now|bowling right now|which bowler|economy|econ|conceded|bowled)\b/.test(
      q,
    ) || wicketsTaken
  const scope = mentionedIdx !== null ? s.cards[mentionedIdx] : null
  if (mentionedIdx === 1 && !scope && !askingAboutBowling) return 'Australia have yet to bat.'
  const cards = scope ? [scope] : s.cards
  const bats = cards.flatMap((x) => x.batters).filter((b) => b.balls)
  const bowlingCards =
    mentionedIdx !== null ? (s.cards[1 - mentionedIdx] ? [s.cards[1 - mentionedIdx]] : []) : s.cards
  const bowl = bowlingCards.flatMap((x) => x.bowlers).filter((b) => b.balls)
  const allBowl = s.cards.flatMap((x) => x.bowlers).filter((b) => b.balls)
  const card = scope || c
  const target = s.cards[0].runs + 1
  const currentBowler = c.bowlers[Math.floor(Math.max(0, c.legalBalls - (c.ended ? 1 : 0)) / 6) % 5]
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
          plural(a.runs, 'run') +
          '.'
        )
      },
    ],
    bowler: [
      /\b(most wickets|best bowler|leading wicket taker|top bowler)\b/,
      () => {
        if (!bowl.length) return refusal
        const b = best(bowl, 'wickets')
        return b.wickets
          ? b.name + ' leads with ' + plural(b.wickets, 'wicket') + '.'
          : 'No wickets yet.'
      },
    ],
    bowlingNow: [
      /\b(who is bowling|whos bowling|current bowler|bowling now|bowling right now|which bowler)\b/,
      () =>
        c.ended
          ? 'The innings has ended.'
          : currentBowler.name +
            ' is bowling now with ' +
            currentBowler.wickets +
            '-' +
            currentBowler.runs +
            ' in ' +
            overs(currentBowler.balls) +
            ' overs.',
    ],
    extras: [
      /\b(extras?|wides?|noballs?)\b/,
      () => card.team + ' have ' + plural(card.extras, 'extra') + '.',
    ],
    target: [
      /\b(target|need|needed|required|to win)\b/,
      () =>
        s.result ||
        (s.innings === 1 && !c.ended
          ? 'The target will be set after India finish batting.'
          : 'Australia need ' +
            plural(target - (s.cards[1]?.runs || 0), 'run') +
            ' from ' +
            plural(120 - (s.cards[1]?.legalBalls || 0), 'ball') +
            ' to reach ' +
            target +
            '.'),
    ],
    rate: [
      /\b(run rate|crr|runrate)\b/,
      () => card.team + ' have a run rate of ' + card.runRate.toFixed(2) + ' runs per over.',
    ],
    last: [/\b(last ball|last delivery|latest ball)\b/, () => last?.commentary || refusal],
    batting: [
      /\b(who is batting|whos batting|at the crease|on strike|current (?:batters?|batsman|striker))\b/,
      () =>
        c.ended
          ? 'The innings has ended.'
          : c.batters[c.striker].name +
            ' is on strike with ' +
            c.batters[c.partner].name +
            ' at the other end.',
    ],
    boundaries: [
      /\b(sixes|six|fours|four|boundaries|boundary)\b/,
      () =>
        plural(
          bats.reduce((n, x) => n + x.fours, 0),
          'four',
        ) +
        ' and ' +
        plural(
          bats.reduce((n, x) => n + x.sixes, 0),
          'six',
          'sixes',
        ) +
        '.',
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
  const findPlayer = (list) =>
    list.find((p) => q.includes(p.name.toLowerCase())) ||
    list.find((p) => new RegExp('\\b' + p.name.toLowerCase().split(' ').at(-1) + '\\b').test(q))
  const bowledPlayer = findPlayer(allBowl)
  if (
    bowledPlayer &&
    /\b(wickets?|wkts?|bowl|bowled|bowling|economy|econ|conceded|given|took|taken|overs?)\b/.test(q)
  )
    return (
      bowledPlayer.name +
      ' has ' +
      plural(bowledPlayer.wickets, 'wicket') +
      ' for ' +
      plural(bowledPlayer.runs, 'run') +
      ' in ' +
      overs(bowledPlayer.balls) +
      ' overs (economy ' +
      rate(bowledPlayer.runs, bowledPlayer.balls).toFixed(2) +
      ').'
    )
  const player = findPlayer(bats)
  if (player && /\b(score|runs?|balls?|fours?|sixes|six|boundaries|boundary|out|dismissed)\b/.test(q))
    return (
      player.name +
      ' has ' +
      plural(player.runs, 'run') +
      ' off ' +
      plural(player.balls, 'ball') +
      ', including ' +
      plural(player.fours, 'four') +
      ' and ' +
      plural(player.sixes, 'six', 'sixes') +
      '.'
    )
  if (/\b(last|this|current) over\b/.test(q)) {
    const previous = /\blast over\b/.test(q) || card.ended
    const deliveries = previous ? card.lastOver : card.overBalls
    if (!deliveries.length)
      return previous ? 'No completed over yet.' : 'The next over has yet to start.'
    const runs = deliveries.reduce(
      (n, value) => n + (typeof value === 'number' ? value : value === 'W' ? 0 : 1),
      0,
    )
    const wickets = deliveries.filter((value) => value === 'W').length
    return (
      card.team +
      ' scored ' +
      plural(runs, 'run') +
      ' and lost ' +
      plural(wickets, 'wicket') +
      (previous ? ' in the last over.' : ' so far this over.')
    )
  }
  // Each card stores the batting team's score alongside the opposition's bowling figures.
  // Resolve the side explicitly before a generic score intent can override the question.
  if (asksWicketCount && !handlers.bowler[0].test(q)) {
    if (wicketsTaken) {
      if (!bowlingCards.length) return 'India have yet to bowl.'
      const total = bowl.reduce((n, player) => n + player.wickets, 0)
      if (mentionedIdx === null) return plural(total, 'wicket') + ' taken in total.'
      const side = mentionedIdx === 0 ? 'India' : 'Australia'
      return side + ' have taken ' + plural(total, 'wicket') + '.'
    }
    return cards.map((x) => x.team + ' have lost ' + plural(x.wickets, 'wicket') + '.').join(' ')
  }
  const matches = Object.keys(handlers).filter((k) => handlers[k][0].test(q))
  if (!matches.length) return refusal
  const choice = await model.choose('Select the match statistic requested, or unknown.', { question }, [
    ...Object.keys(handlers),
    'unknown',
  ])
  return handlers[matches.includes(choice) ? choice : matches[0]][1]()
}
