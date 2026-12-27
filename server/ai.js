const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)

const variants = {
  0: [
    'No run. A dot ball for {b}.',
    '{a} gets nothing from this one.',
    '{b} keeps {a} quiet.',
    'Dot ball! No change to the total.',
    'No run for {a} off {b}.',
    '{b} gives nothing away.',
  ],
  1: [
    '{a} takes a single and changes ends.',
    'One more for {a}.',
    'A single added to the total.',
    '{a} picks up one off {b}.',
    'One run off the bat.',
    'A single for {a}.',
  ],
  2: [
    '{a} comes back for a second.',
    'Two runs added to the total.',
    'A pair of runs for {a}.',
    '{a} picks up two off {b}.',
    'Another two to the total.',
    'Two more off {b}.',
  ],
  3: [
    '{a} makes it back for three.',
    'Three runs off the bat.',
    'Three more for {a}.',
    '{a} takes three off {b}.',
    'Three runs added to the total.',
    'Three off {b}.',
  ],
  4: [
    'Four! {a} finds the boundary.',
    '{a} gets four off {b}.',
    'That’s a boundary! Four more for {a}.',
    'Four runs for {a}!',
    '{b} concedes four as {a} puts it away.',
    'Boundary off {b} for four.',
  ],
  6: [
    'Six! {a} clears the rope.',
    'All the way for six!',
    '{a} takes {b} for six.',
    'Over the boundary for six from {a}!',
    'Maximum! {a} gets hold of {b}.',
    'Six more for {a}!',
  ],
  W: [
    'Out! {b} dismisses {a}.',
    'A breakthrough for {b}! {a} departs.',
    'Wicket! That’s the end of {a}’s innings.',
    '{b} strikes! {a} has to walk back.',
    'Big wicket for {b}, removing {a}.',
    'Gone! {a} falls to {b}.',
  ],
  Wd: [
    'Wide from {b}. An extra run.',
    'A wide adds one to the total.',
    'Wide! That won’t count as a legal delivery.',
    'Wide called against {b}.',
    'Free run from {b} with a wide delivery.',
    'One more to extras. Wide from {b}.',
  ],
  Nb: [
    'No-ball from {b}. One extra.',
    'No-ball! One added to the total.',
    'An extra run off a no-ball.',
    'No-ball called against {b}.',
    '{b} concedes an extra with a no-ball.',
    'No-ball called! One added to extras.',
  ],
}
export function line(ball, n = ball.seq % variants[ball.outcome].length) {
  const list = variants[ball.outcome]
  return list[n % list.length].replace('{a}', ball.batter).replace('{b}', ball.bowler)
}
export async function comment(model, ball) {
  // Constrain generation to complete, fact-checked sentences for this outcome.
  const { outcome, wicket, overRuns, score, team } = ball
  const detail = ball.inningsEnd
    ? team + ' finish on ' + score.runs + '/' + score.wickets + ' (' + score.overs + ' ov).'
    : ball.overEnd
      ? overRuns === 0
        ? 'A maiden over.'
        : plural(overRuns, 'run') + ' from over ' + ball.over + '.'
      : wicket
        ? team + ' are ' + score.runs + ' for ' + score.wickets + '.'
        : overRuns
          ? plural(overRuns, 'run') + ' from the over so far.'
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
  const sentence = line(ball, (ball.seq + choices.indexOf(choice)) % variants[outcome].length)
  if (ball.inningsEnd || ball.overEnd || wicket || (choice === 'B' && detail))
    return sentence + ' ' + detail
  if (choice === 'C')
    return sentence + ' ' + team + ' ' + score.runs + '/' + score.wickets + ' (' + score.overs + ' ov).'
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
export { answer, refusal } from './questions.js'

// One shared decision per completed over. Only the supplied facts can be published.
export async function overInsight(model, card, balls, target = null) {
  const last = balls.at(-1)
  const start = Math.max(1, last.over - 4)
  const recent = balls.filter((b) => b.over >= start)
  const runs = recent.reduce((n, b) => n + b.runs, 0)
  const lost = recent.filter((b) => b.wicket).length
  const facts = {
    form:
      card.team +
      ' scored ' +
      runs +
      ' for ' +
      lost +
      ' in ' +
      (start === last.over ? 'over ' + start : 'overs ' + start + '–' + last.over) +
      '.',
    peak:
      'Best over for ' +
      card.team +
      ' so far: ' +
      card.bestOver.runs +
      ' runs in over ' +
      card.bestOver.over +
      '.',
  }
  const gap = balls
    .slice(balls.findLastIndex((b) => b.outcome === 4 || b.outcome === 6) + 1)
    .filter((b) => b.legal).length
  if (gap >= 8) facts.drought = card.team + ' went ' + gap + ' balls without a boundary.'
  if (target && card.legalBalls < 120) {
    const required = ((target - card.runs) * 6) / (120 - card.legalBalls)
    facts.chase =
      'After ' +
      last.over +
      ' overs, Australia needed ' +
      required.toFixed(2) +
      ' per over at a current rate of ' +
      card.runRate.toFixed(2) +
      '.'
  }
  const previous = balls.find((b) => b.over === last.over - 1 && b.overEnd)
  if (previous && Math.abs(last.overRuns - previous.overRuns) >= 8) {
    facts.swing =
      'Over ' +
      last.over +
      ' brought ' +
      last.overRuns +
      ' runs after ' +
      previous.overRuns +
      ' in the previous over.'
  }
  const economical = card.bowlers
    .filter((p) => p.balls >= 6)
    .sort((a, b) => a.runs / a.balls - b.runs / b.balls)[0]
  if (economical)
    facts.bowling =
      economical.name +
      ' had the best economy at ' +
      ((6 * economical.runs) / economical.balls).toFixed(2) +
      ' runs per over (min. 6 balls).'
  for (const p of card.batters.filter((p) => !p.out)) {
    const left = (p.runs >= 50 ? 100 : 50) - p.runs
    if (left > 0 && left <= 8)
      facts.milestone =
        p.name +
        ' was ' +
        left +
        ' away from ' +
        (p.runs >= 50 ? 100 : 50) +
        ' at the end of over ' +
        last.over +
        '.'
  }
  const pick =
    model.mode === 'local'
      ? await model.choose('Select the most newsworthy cricket insight.', facts, Object.keys(facts))
      : ''
  const ai = Object.hasOwn(facts, pick)
  return {
    seq: last.seq,
    cycle: last.cycle,
    innings: last.innings,
    over: last.over,
    ai,
    text: ai
      ? facts[pick]
      : facts.milestone || facts.swing || facts.drought || facts.chase || facts.form,
  }
}
