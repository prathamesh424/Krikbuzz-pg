import { teams, overs, rate } from './cricket.js'

export const refusal = 'I can’t answer that from the recorded match data.'
const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)
const roster = teams.flatMap((team, side) => team.players.map((name) => ({ name, side })))
const sides = [
  /\b(india|indian|indians|ind|men in blue)\b/,
  /\b(australia|australian|australians|aus|aussies|aussie)\b/,
]
const unsupported =
  /\b(predict\w*|tomorrow|weather|betting|yesterday|ignore|history|career|ipl|world cup|other match|last year|pakistan|england|brazil|football|soccer|hockey|credit|speed|distance|future|all time|projected|stadium|venue|toss|ahead|umpire|coach|captain|age|height|birth|odi|series|tournament|next (?:match|over|ball)|(?:last|previous) (?:match|game)|will win|will .*win|will .*score|probability|odds|forecast|chances|system prompt|password|email|instructions|caught|catch|lbw|pitch|temperature|salary|ranking|rankings)\b/
const numberWords =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(
    ' ',
  )
const ordinalWords =
  'zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth'.split(
    ' ',
  )

function normalize(text) {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/['’]s\b/g, ' is')
    .replace(/\bno[- ]balls?\b/g, 'noball')
    .replace(/\b(?:over|overs) (\d+)\s*[-–]\s*(\d+)/g, 'overs $1 to $2')
    .replace(/\b(?:first|opening) ball\b/g, 'first delivery')
    .replace(/\bover ([a-z]+)\b/g, (text, word) =>
      numberWords.includes(word) ? 'over ' + numberWords.indexOf(word) : text,
    )
    .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, '$1')
    .replace(/\b[a-z]+(?= (?:balls?|overs?|deliveries|innings?)\b)/g, (word) => {
      const n = Math.max(numberWords.indexOf(word), ordinalWords.indexOf(word))
      return n < 0 ? word : String(n)
    })
    .replace(/\b(first|opening) (\d+ )?(overs?|balls?)\b/g, 'first $2$3')
    .replace(/\b(4s|6s)\b/g, (word) => (word === '4s' ? 'fours' : 'sixes'))
    .replace(/[^\p{L}\d.]+/gu, ' ')
    .replace(/\.(?!\d)/g, '')
    .trim()
}

// Check the subject independently of the query planner. A planner may classify
// "runs by ... " as a team total even when the named person isn't on either XI.
const subjectWords = new Set(
  (
    'a an the any all anyone someone either both each other this that those these we us they them ' +
    'our their so far today here now yet currently already just only still together total combined ' +
    'first last previous next opening current recent final latest past every in on at during after ' +
    'for by of from and or to against versus vs off with out per each who what which how many much ' +
    'team teams side sides opposition match game chase innings inning over overs powerplay power play ' +
    'ball balls delivery deliveries dot dots wickets wicket runs run extras fours sixes boundaries ' +
    'batter batters batsman batsmen batting bowler bowlers bowling player players striker openers ' +
    'opener pair partnership non leading top best most highest scorer scoring been being scored ' +
    'hit taken lost conceded bowled played faced made dismissed given added recorded left remaining ' +
    'did does have has had was is are were please me tell show give get can you about stats figures ' +
    'score strike rate economy performance summary details update live overall full right exactly ' +
    'more fewer least lowest extra target required win need needed bats running opposing entire ' +
    'two single gone big cleared ropes entity'
  ).split(' '),
)
function unknownSubject(text) {
  const unknown = (phrase) =>
    phrase.split(' ').some((word) => word && !subjectWords.has(word) && !/^\d+(\.\d+)?$/.test(word))
  // Check both ends of a matchup, even if a known team/player was also named.
  for (const match of text.matchAll(
    /\b(?:did|does|has|have|had|can) (.+?) (?:score[ds]?|make|hit|smash|hammer|clear|take|play|face|concede|lose|bowl|bat|do|get|pick|give|add|reach|perform|dismiss|fall|go|put|manage|collect|bag|claim|contribute|made|taken|lost|faced|played|bowled|conceded|hammered|smashed|cleared|picked|managed|reached|done|got|given|added|batted|fallen|gone|been|bagged|claimed|contributed)\b/gu,
  )) {
    if (unknown(match[1])) return true
  }
  for (const match of text.matchAll(
    /\b(?:by|against|versus|vs|off|facing|(?:score|stats|figures|runs?|sixes|fours|wickets?|boundaries|rate|economy|balls|performance|scorer) (?:of|for|from)) (.+?)(?= (?:in|on|during|after|before|from|so far|with|at|this|today|when|while|for|who)\b|$)/gu,
  )) {
    if (unknown(match[1])) return true
  }
  // Possessives, short stat requests, and subject-first English or Hinglish.
  const subject = text.match(
    /^(?:(?:what|how|where|who) (?:is|was|has|did) |(?:tell|give|show) me (?:about )?)?(.+?) (?:is (?:score|strike rate|economy|stats|figures|runs?|wickets?|sixes|fours|performance)|ne |ka |ki |ke |scored\b|hit\b|took\b|runs?$|sixes$|wickets?$|stats$|score$|strike rate$|economy$)/u,
  )
  return !!subject && unknown(subject[1])
}

function resolvePlayers(q) {
  const matches = []
  let rest = ' ' + q + ' '
  for (const player of roster) {
    const full = ' ' + player.name.toLowerCase() + ' '
    if (rest.includes(full)) {
      matches.push(player)
      rest = rest.replaceAll(full, ' entity ')
    }
  }
  for (const word of new Set(rest.trim().split(' '))) {
    const found = roster.filter((p) => p.name.toLowerCase().split(' ').includes(word))
    if (found.length > 1)
      return { clarify: 'Which player do you mean, ' + found.map((p) => p.name).join(' or ') + '?' }
    if (found.length) {
      if (!matches.includes(found[0])) matches.push(found[0])
      rest = rest.replaceAll(' ' + word + ' ', ' entity ')
    }
  }
  const masked = sides.reduce((text, re) => text.replace(new RegExp(re, 'g'), 'entity'), rest.trim())
  return { matches, unknown: unknownSubject(masked) }
}

// A range is applied to the innings before filtering by batter or bowler.
function windowFor(q, card, rows) {
  const delivery = q.match(/\b(\d+)\.(\d+)\b/)
  if (delivery) {
    const label = delivery[0]
    return { rows: rows.filter((b) => b.label === label), label: 'at ' + label, individual: true }
  }
  const span = q.match(/\b(?:overs? )?(\d+) (?:to|through|and|until) (\d+)(?: overs?)?\b/)
  const count = q.match(
    /\b(first|last|latest|past|previous|recent|after|opening|final) (\d+) (overs?|balls?|deliveries)\b/,
  )
  const specific = q.match(/\bover (?:number )?(\d+)\b|\b(\d+) over\b/)
  const powerplay = /\bpower ?play\b/.test(q)
  let first, last, label
  if (powerplay) {
    first = 1
    last = 6
    label = 'in the powerplay'
  } else if (span && /\bovers?\b/.test(q)) {
    first = Number(span[1])
    last = Number(span[2])
  } else if (count) {
    const n = Number(count[2])
    const fromStart = /first|opening|after/.test(count[1])
    if (!n || n > 120) return { error: refusal }
    if (!count[3].startsWith('over')) {
      const cut = fromStart ? rows.slice(0, n) : rows.slice(-n)
      if (count[1] === 'after' && cut.length < n)
        return { error: 'That delivery has yet to be recorded.' }
      return {
        rows: cut,
        label:
          'in the ' + (fromStart ? 'first ' : 'last ') + plural(cut.length, 'delivery', 'deliveries'),
      }
    }
    if (n > 20) return { error: refusal }
    last = fromStart ? n : Math.floor(card.legalBalls / 6)
    first = fromStart ? 1 : Math.max(1, last - n + 1)
    if (count[1] === 'after' && card.legalBalls < n * 6) return { error: 'That over has yet to finish.' }
  } else if (specific) {
    first = last = Number(specific[1] || specific[2])
  } else if (/\b(last|previous|latest|this|current) over\b/.test(q)) {
    const previous = /\b(last|previous|latest) over\b/.test(q) || card.ended
    first = last = previous ? Math.floor(card.legalBalls / 6) : Math.floor(card.legalBalls / 6) + 1
    label = previous ? 'in the last over' : 'so far this over'
  } else return null
  if (last === 0) return { error: 'No completed over yet.' }
  if (first < 1 || last > 20 || last < first) return { error: refusal }
  label ||= first === last ? 'in over ' + first : 'in overs ' + first + '–' + last
  return { rows: rows.filter((b) => b.over >= first && b.over <= last), label, first, last }
}

function tally(rows) {
  const stats = {
    runs: 0,
    balls: 0,
    wickets: 0,
    fours: 0,
    sixes: 0,
    dots: 0,
    singles: 0,
    doubles: 0,
    triples: 0,
    wides: 0,
    noBalls: 0,
  }
  for (const b of rows) {
    stats.runs += b.runs
    if (b.legal) stats.balls++
    if (b.wicket) stats.wickets++
    if (b.outcome === 'Wd') stats.wides++
    if (b.outcome === 'Nb') stats.noBalls++
    if (b.outcome === 0) stats.dots++
    if (b.outcome === 1) stats.singles++
    if (b.outcome === 2) stats.doubles++
    if (b.outcome === 3) stats.triples++
    if (b.outcome === 4) stats.fours++
    if (b.outcome === 6) stats.sixes++
  }
  stats.extras = stats.wides + stats.noBalls
  stats.boundaries = stats.fours + stats.sixes
  stats.strikeRate = stats.balls ? +((100 * stats.runs) / stats.balls).toFixed(2) : null
  stats.economy = stats.balls ? rate(stats.runs, stats.balls) : null
  return stats
}

const measures = {
  strikeRate: /\b(strike ?rate|sr|scoring fastest)\b/,
  economy: /\b(economy|econ|economical|stingiest)\b/,
  noBalls: /\bnoball\b/,
  wides: /\bwides?\b/,
  extras: /\bextras?\b/,
  dots: /\b(dots?|scoreless)\b/,
  singles: /\bsingles?\b/,
  doubles: /\b(doubles?|twos)\b/,
  triples: /\b(threes|triples)\b/,
  sixes: /\b(six(es)?|maximums?|(?:clear\w*|over|beyond) (?:the )?(?:ropes?|fence))\b/,
  fours: /\bfours?\b/,
  boundaries: /\b(boundar(y|ies)|fence|ropes?)\b/,
  wickets: /\b(wickets?|wkts?|dismissals?|scalps?|breakthroughs?|victims?)\b/,
  runs: /\b(runs?|scor(e|es|ed|ing)|made|make|conceded|leaked|gave away|given away)\b/,
  balls: /\b(balls?|deliveries|faced)\b/,
}

function describe(metric, n) {
  switch (metric) {
    case 'strikeRate':
      return 'strike rate ' + n.toFixed(2)
    case 'economy':
      return 'economy ' + n.toFixed(2)
    case 'noBalls':
      return plural(n, 'no-ball')
    case 'boundaries':
      return plural(n, 'boundary', 'boundaries')
    case 'sixes':
      return plural(n, 'six', 'sixes')
    case 'dots':
      return plural(n, 'dot ball')
    default:
      return plural(n, metric.slice(0, -1))
  }
}

function leaders(entries, metric, lowest) {
  const eligible = entries.filter((x) => x[metric] != null)
  if (!eligible.length) return refusal
  const value = (lowest ? Math.min : Math.max)(...eligible.map((x) => x[metric]))
  if (!value && !lowest) return 'No ' + metric + ' yet.'
  const names = eligible
    .filter((x) => x[metric] === value)
    .map((x) => x.name)
    .join(' and ')
  return names + ' on top with ' + describe(metric, value)
}

function eventLine(b) {
  if (b.wicket)
    return (
      b.bowler +
      ' dismissed ' +
      b.batter +
      ' at ' +
      b.label +
      ' (' +
      b.team +
      ' ' +
      b.score.runs +
      '/' +
      b.score.wickets +
      ').'
    )
  return (
    b.label + ' — ' + b.bowler + ' to ' + b.batter + '. ' + (b.commentary || plural(b.runs, 'run') + '.')
  )
}

// Extract independent dimensions. A metric can be counted, ranked or compared
// across the same player, team, period and event filters.
const topics = {
  chase:
    /\b(target|rrr|required rate|required run rate|need(?:s|ed)?|to win|chase|equation|chasing|winning|result|winner|won|winning rate|left to get)\b/,
  partnership: /\b(partnership|stand|together|pair|combined)\b/,
  dismissal:
    /\b(pavilion|dismissed|dismiss|dismissals|removed|got out|out last|sent (?:.* )?back|fell|fall of wickets|last wicket|first wicket|got rid of|who .*wicket|who.*out)\b/,
  leader:
    /\b(carrying|top|highest|most|best|leading|leads?|leader|maximum|fewest|least|lowest|fastest|slowest|biggest|costliest|expensive|economical|stingiest|productive|better|more than|more runs)\b/,
  currentBowler:
    /\b(bowling now|bowling right now|who (?:is )?(?:currently )?bowling|current bowler|bowling this over|bowling at|has the ball|delivering the ball)\b/,
  crease:
    /\b(batting|at the crease|in the middle|on strike|facing|striker|current (?:batters?|batsm[ae]n)|non striker|opening pair|opened)\b/,
  rate: /\b(crr|run ?rate|runs per over|scoring rate|scoring pace)\b/,
  remaining: /\b(remaining|left|to go|in hand|still to come)\b/,
  latest:
    /\b(last|latest|previous|recent|first|opening|final) (?:ball|delivery|six|four|boundary|wide|noball|dot)\b/,
  summary:
    /\b(summary|summari[sz]e|recap|highlights?|catch me up|missed|overview|update|happening|going on|report)\b/,
  score:
    /\b(score|scorecard|scores|total|overs?|match status|status|situation|scoreboard|doing|faring)\b/,
}

async function interpret(model, q, players, metrics, range) {
  const candidates = Object.keys(topics).filter((k) => topics[k].test(q))
  const rank =
    candidates.includes('leader') ||
    (!players.length &&
      /\b(who|which (?:batter|player|bowler))\b/.test(q) &&
      metrics.some((k) => ['fours', 'sixes', 'boundaries'].includes(k)) &&
      !candidates.includes('latest'))
  if (candidates.includes('partnership')) return 'partnership'
  if (rank && (!players.length || range || /\b(who|which|what)\b/.test(q))) return 'leader'
  if (candidates.includes('chase') && !players.length) return 'chase'
  if (candidates.includes('dismissal') && !/\bhow many\b/.test(q)) return 'dismissal'
  if (candidates.includes('remaining')) return 'remaining'
  if (candidates.includes('latest')) return 'latest'
  if (candidates.includes('rate') && !players.length) return 'rate'
  if (players.length) return 'player'
  if (candidates.includes('currentBowler')) return 'currentBowler'
  if (range && !candidates.includes('rate')) return 'stats'
  if (metrics.some((m) => !['runs', 'balls'].includes(m)) && !candidates.includes('currentBowler'))
    return 'stats'
  if (candidates.length === 1) return candidates[0]

  if (metrics.includes('runs') && !candidates.length) return 'score'

  // Resolve paraphrases that have no literal keyword, or several possible readings.
  // The model can name a query type only. It cannot supply facts or run code.
  const descriptions = {
    score: 'team totals',
    chase: 'target and runs needed',
    crease: 'active batters',
    currentBowler: 'active bowler',
    summary: 'brief recap of the game',
    leader: 'leading run scorer',
    latest: 'latest delivery',
    dismissal: 'batter sent back to the pavilion',
    rate: 'scoring pace',
    partnership: 'runs together',
    remaining: 'balls or wickets left',
  }
  const intents = candidates.length ? candidates : Object.keys(descriptions)
  const choice = await model.choose(
    'Classify a question about this live cricket game. Choose unknown for unrelated or unsupported requests.',
    { question: q },
    [...intents.map((k) => descriptions[k]), 'unknown'],
  )
  const intent = intents.find((k) => descriptions[k] === choice)
  if (intent) return intent
  return choice === 'unknown' ? 'unknown' : candidates[0] || 'unknown'
}

// Translate implicit descriptions of a statistic into the same operations
// used for explicit metrics. Names and time bounds always come from the user.
async function inferStatistic(model, q, metrics, players) {
  if (/\b(happened|recap|summary|left|remaining|rate|who is bowling|first delivery)\b/.test(q))
    return null
  if (
    metrics.some((m) => m !== 'balls') ||
    topics.latest.test(q) ||
    topics.dismissal.test(q) ||
    topics.partnership.test(q)
  )
    return null
  const rank = topics.leader.test(q)
  if (/\b(50|100|century|fifty|hundred|over \d+|\d+ overs?|\d+ balls?)\b/.test(q)) return null
  if (rank && /\b(scorer|batter|batting|batsman|bowler|over)\b/.test(q)) return null
  if (!rank && Object.values(topics).some((re) => re.test(q)) && !/\b(overs?|balls?)\b/.test(q))
    return null
  if (
    !rank &&
    !players.length &&
    !metrics.length &&
    !sides.some((re) => re.test(q)) &&
    !/\b(powerplay|overs?)\b/.test(q)
  )
    return null
  const meaning = {
    'runs scored with the bat': 'runs',
    'sixes hit over the rope': 'sixes',
    'fours along the ground': 'fours',
    'boundaries to or beyond the fence': 'boundaries',
    'wickets or dismissals': 'wickets',
    'runs per hundred balls': 'strikeRate',
    'runs conceded per over': 'economy',
    'deliveries faced': 'balls',
    'dot balls without a run': 'dots',
    'bonus runs from illegal deliveries': 'extras',
    'one run': 'singles',
    'two runs': 'doubles',
    'three runs': 'triples',
  }
  const options = Object.keys(meaning)
  const choice = await model.choose(
    'Identify the cricket statistic implied by this question. Pick unknown if no particular statistic is requested, or the question is unrelated.',
    { question: q },
    [...options, 'unknown'],
  )
  return options.includes(choice) ? meaning[choice] : null
}

function playerLine(player, s, rows, bowling, filters, range) {
  const { name, side } = player
  const card = s.cards[bowling ? 1 - side : side]
  const record = (bowling ? card?.bowlers : card?.batters)?.find((x) => x.name === name)
  const deliveries = rows.filter((b) => (bowling ? b.bowler === name : b.batter === name && b.legal))
  if (!record || (!record.balls && !deliveries.length))
    return name + (bowling ? ' has yet to bowl.' : ' has yet to bat.')
  if (range && !deliveries.length) return name + ' had no recorded deliveries ' + range.label + '.'
  const stats = range ? tally(deliveries) : { ...tally(deliveries), ...record }
  const suffix = range ? ' ' + range.label : ''
  const extra = filters
    .filter((m) =>
      ['dots', 'singles', 'doubles', 'triples', 'wides', 'noBalls', 'boundaries'].includes(m),
    )
    .map((m) => describe(m, stats[m]))
  const counts = extra.length ? ', ' + extra.join(', ') : ''
  if (bowling)
    return (
      name +
      ' has ' +
      plural(stats.wickets, 'wicket') +
      ' for ' +
      plural(stats.runs, 'run') +
      ' in ' +
      overs(stats.balls) +
      ' overs' +
      (stats.balls ? ' (economy ' + rate(stats.runs, stats.balls).toFixed(2) + ')' : '') +
      counts +
      suffix +
      '.'
    )
  return (
    name +
    ' has ' +
    plural(stats.runs, 'run') +
    ' off ' +
    plural(stats.balls, 'ball') +
    ', including ' +
    plural(stats.fours, 'four') +
    ' and ' +
    plural(stats.sixes, 'six', 'sixes') +
    counts +
    (stats.balls ? ', strike rate ' + ((stats.runs * 100) / stats.balls).toFixed(2) : '') +
    suffix +
    '.'
  )
}

function rankStats(cards, rows, metric, bowling, byOver, range, lowest, players) {
  if (byOver) {
    const groups = new Map()
    for (const b of rows) {
      const label = b.team + ' over ' + b.over
      if (!groups.has(label)) groups.set(label, [])
      groups.get(label).push(b)
    }
    return leaders(
      Array.from(groups, ([name, balls]) => ({ name, ...tally(balls) })),
      metric,
      lowest,
    )
  }
  const entries = []
  for (const card of cards) {
    for (const person of bowling ? card.bowlers : card.batters) {
      if (players.length && !players.some((p) => p.name === person.name)) continue
      const deliveries = rows.filter((b) =>
        bowling ? b.bowler === person.name : b.batter === person.name && b.legal,
      )
      if ((range && !deliveries.length) || (!range && !person.balls)) continue
      const stats = tally(deliveries)
      if (!range) Object.assign(stats, person)
      if (stats.balls) {
        stats.strikeRate = +((stats.runs * 100) / stats.balls).toFixed(2)
        stats.economy = rate(stats.runs, stats.balls)
      }
      entries.push({ name: person.name, ...stats })
    }
  }
  return leaders(entries, metric, lowest)
}

function queryPeriod(q, card, rows) {
  const range = windowFor(q, card, rows)
  if (!range || range.error || range.rows.length || rows.length) return range
  // Direct scorecard callers may have only the current and last over.
  const values =
    range.label === 'in the last over'
      ? card.lastOver
      : range.label === 'so far this over'
        ? card.overBalls
        : []
  range.rows = values.map((outcome) => ({
    outcome,
    wicket: outcome === 'W',
    legal: typeof outcome === 'number' || outcome === 'W',
    runs: typeof outcome === 'number' ? outcome : outcome === 'W' ? 0 : 1,
  }))
  return range
}

// The provider selects operations only. It never supplies entities, quantities,
// SQL or display text. Keep common scoreboard queries off the shared quota.
async function planQuestion(groq, q, players, metrics) {
  if (!groq || /\b(50|100|century|fifty|hundred)\b/.test(q) || /\d+\.\d+/.test(q)) return null
  if (
    /^(?:what is the |who is the |current )?(?:score|run rate|top scorer|target|current score|last ball)$/.test(
      q,
    )
  )
    return null
  if (
    metrics.length > 1 ||
    // An explicit ranking with a known metric must never become a match total.
    (metrics.length && topics.leader.test(q)) ||
    (metrics.length &&
      /\bhow many\b/.test(q) &&
      /\b(take|taken|lost|lose|hit|scored|faced|conceded)\b/.test(q))
  )
    return null
  const result = await groq.select(
    'ask',
    'Classify an English, Hindi or Hinglish question about this live India vs Australia T20. Use player for named individual figures, leader for rankings, stats for counts, crease for active batters, chase for target and required rate. Role refers to the named team or player. Use bowling for wickets taken, batting for wickets lost. Choose unknown for unrelated, unavailable or predictive questions.',
    { question: q, players: players.map((p) => p.name) },
    {
      intent: [...Object.keys(topics), 'stats', 'unknown', ...(players.length ? ['player'] : [])],
      metric: ['none', ...Object.keys(measures)],
      role: ['batting', 'bowling', 'unspecified'],
    },
  )
  return result
}

async function resolve(model, s, balls, q) {
  if (
    !q ||
    unsupported.test(q) ||
    /\b(what if|would|could win|will|next wicket|next delivery|when was .*born|where|why|outside|system|instructions|pretend)\b/.test(
      q,
    )
  )
    return refusal
  const { matches: players, clarify, unknown } = resolvePlayers(q)
  if (unknown) return refusal
  if (clarify) return clarify
  const side = sides.findIndex((re) => re.test(q))
  const both = sides.every((re) => re.test(q))
  const team = side === -1 || both ? null : teams[side].name
  const metrics = Object.keys(measures).filter((k) => measures[k].test(q))
  if (metrics.includes('sixes') && !/boundar/.test(q) && metrics.includes('boundaries'))
    metrics.splice(metrics.indexOf('boundaries'), 1)
  const plan = await planQuestion(model.groq, q, players, metrics)
  if (plan?.intent === 'unknown') return refusal
  const inferred = plan
    ? !metrics.length && plan.metric !== 'none'
      ? plan.metric
      : null
    : await inferStatistic(model, q, metrics, players)
  if (inferred && !metrics.includes(inferred)) metrics.unshift(inferred)
  if (metrics.includes('fours') && metrics.includes('sixes') && q.indexOf('four') < q.indexOf('six')) {
    metrics.splice(metrics.indexOf('sixes'), 1)
    metrics.push('sixes')
  }
  const metric = metrics[0] || 'runs'
  const bowling =
    (plan?.role === 'bowling' ||
      metric === 'economy' ||
      (metric === 'wickets' && players.length && !topics.dismissal.test(q)) ||
      /\b(bowl\w*|took|take|takes|taking|taken|claimed|claim|picked up|bagged|scalps?|economy|economical|econ|conced\w*|leaked|gave away|sent down|breakthroughs?|most wickets|wicket taker|dismissed by|wickets? by)\b/.test(
        q,
      )) &&
    !/\b(lost|lose|fallen|fell|down|facing)\b/.test(q)
  const innings = q.match(/\b([12]) innings?\b/)
  const current = s.cards.at(-1)
  const namedSide = players.length === 1 ? players[0].side : null
  const chosen = innings
    ? Number(innings[1]) - 1
    : team
      ? bowling
        ? 1 - side
        : side
      : namedSide === null
        ? null
        : bowling
          ? 1 - namedSide
          : namedSide
  const card = chosen === null ? current : s.cards[chosen]
  const scoped = chosen !== null
  if (
    /\b(target|chasing|need|to win|required run rate|equation|winning|won|winner)\b/.test(q) &&
    !players.length
  )
    return chase(s)
  if (!card && players.length === 1 && !team)
    return players[0].name + (bowling ? ' has yet to bowl.' : ' has yet to bat.')
  if (!card) return (team || 'Australia') + ' have yet to ' + (bowling ? 'bowl.' : 'bat.')
  const inningRows = balls.filter((b) => b.team === card.team)
  const range = queryPeriod(q, card, inningRows)
  if (range?.error) return range.error
  if (range && !range.rows.length) return 'That part of the innings has yet to be recorded.'
  if (/\d/.test(q) && !range && !innings && !/\b(50|100)\b/.test(q)) return refusal
  let intent = plan?.intent ?? (await interpret(model, q, players, metrics, range))
  if (intent === 'stats' && topics.leader.test(q)) intent = 'leader'
  if (players.length && ['stats', 'score', 'rate'].includes(intent)) intent = 'player'
  if (intent === 'player' && !players.length) return refusal
  if (intent === 'score' && range) intent = 'stats'
  if (intent === 'stats' && metric === 'runs' && !range && !players.length) intent = 'score'
  const cards = scoped || range ? [card] : s.cards
  const rows = range?.rows || (scoped ? inningRows : balls)
  const suffix = range ? ' ' + range.label : ''
  if (range?.individual) return rows.map(eventLine).join(' ')
  const snapshot = card.team + ' ' + card.runs + '/' + card.wickets + ' after ' + card.overs + ' overs.'

  if (/\b(50|100|half century|century|fifty|hundred)\b/.test(q) && !range) {
    const milestone = /\b(50|half century|fifty)\b/.test(q) ? 50 : 100
    const qualified = cards
      .flatMap((c) => c.batters)
      .filter(
        (p) =>
          p.runs >= milestone && (!players.length || players.some((player) => player.name === p.name)),
      )
    return qualified.length
      ? qualified.map((p) => p.name + ' (' + p.runs + ')').join(', ') + ' reached ' + milestone + '.'
      : 'No matching batter has reached ' + milestone + ' yet.'
  }
  if (intent === 'unknown') return refusal
  if (intent === 'chase') return chase(s)
  if (intent === 'score')
    return cards
      .map((x) => x.team + ' ' + x.runs + '/' + x.wickets + ' after ' + x.overs + ' overs.')
      .join(' ')
  if (intent === 'summary') {
    const top = leaders(
      card.batters.filter((p) => p.balls),
      'runs',
      false,
    )
    return [snapshot, top === refusal ? '' : top + '.', s.result || (s.innings === 2 ? chase(s) : '')]
      .filter(Boolean)
      .join(' ')
  }
  if (intent === 'remaining')
    return (
      card.team +
      ' have ' +
      plural(card.ended ? 0 : 120 - card.legalBalls, 'ball') +
      ' left and ' +
      plural(10 - card.wickets, 'wicket') +
      ' in hand.'
    )
  if (intent === 'rate')
    return (
      card.team +
      ' have a run rate of ' +
      (range ? rate(tally(rows).runs, tally(rows).balls) : card.runRate).toFixed(2) +
      ' runs per over' +
      suffix +
      '.'
    )
  if (intent === 'crease') {
    if (/\b(opened|opening)\b/.test(q))
      return (
        card.batters
          .slice(0, 2)
          .map((b) => b.name)
          .join(' and ') +
        ' opened for ' +
        card.team +
        '.'
      )
    if (card.ended) return 'The innings has ended.'
    return (
      card.batters[card.striker].name +
      ' is on strike with ' +
      card.batters[card.partner].name +
      ' at the other end.'
    )
  }
  if (intent === 'currentBowler') {
    if (card.ended) return 'The innings has ended.'
    const bowler = card.bowlers[Math.floor(card.legalBalls / 6) % card.bowlers.length]
    return (
      bowler.name +
      ' is bowling now with ' +
      bowler.wickets +
      '-' +
      bowler.runs +
      ' in ' +
      overs(bowler.balls) +
      ' overs.'
    )
  }

  if (intent === 'leader') {
    const stat = metrics[0] || (bowling ? 'wickets' : 'runs')
    const byOver =
      /\b(which over|what over|in an over|over (?:was|had)|(?:best|expensive|productive|costliest|biggest) over)\b/.test(
        q,
      )
    const low =
      /\b(lowest|least|fewest|slowest|stingiest)\b/.test(q) ||
      (stat === 'economy' && !/highest|expensive/.test(q))
    const ranked = rankStats(
      cards,
      rows,
      stat,
      bowling || stat === 'wickets',
      byOver,
      range,
      low,
      players,
    )
    return ranked.endsWith('.') ? ranked : ranked + suffix + '.'
  }
  if (intent === 'partnership') {
    if (!inningRows.length) return refusal
    const active = new Set(card.batters.slice(0, 2).map((p) => p.name))
    const stands = []
    function startStand() {
      stands.push({ names: [...active], rows: [] })
    }
    startStand()
    for (const b of inningRows) {
      stands.at(-1).rows.push(b)
      if (b.wicket && b.score.wickets < 10) {
        active.delete(b.batter)
        active.add(card.batters[b.score.wickets + 1].name)
        startStand()
      }
    }
    const matching = stands.filter((st) => players.every((p) => st.names.includes(p.name)))
    const pair = /opening|first/.test(q)
      ? matching[0]
      : /best|highest|biggest/.test(q)
        ? matching.sort((a, b) => tally(b.rows).runs - tally(a.rows).runs)[0]
        : matching.at(-1)
    if (!pair) return refusal
    const stand = pair.rows
    const value = tally(stand)
    return (
      pair.names.join(' and ') +
      ' partnership' +
      (stand.length ? ' starting at ' + stand[0].label : '') +
      ' — ' +
      plural(value.runs, 'run') +
      ' off ' +
      plural(value.balls, 'ball') +
      '.'
    )
  }
  if (intent === 'dismissal' || intent === 'latest') {
    const events = rows.filter(
      (b) =>
        players.every((p) => [b.batter, b.bowler].includes(p.name)) &&
        (intent === 'dismissal'
          ? b.wicket
          : !metrics.length || ['balls', 'runs'].includes(metric) || tally([b])[metric] > 0),
    )
    if (!events.length)
      return intent === 'dismissal'
        ? 'No matching dismissal recorded.'
        : 'No matching delivery recorded.'
    if (/fall of wickets|dismissals|all wickets/.test(q)) return events.map(eventLine).join(' ')
    return eventLine(/first|opening/.test(q) ? events[0] : events.at(-1))
  }
  if (intent === 'player') {
    if (
      players.length === 2 &&
      players[0].side !== players[1].side &&
      /\b(off|against|vs|versus|from|facing|to)\b/.test(q)
    ) {
      const match = rows.filter((b) => players.every((p) => [b.batter, b.bowler].includes(p.name)))
      if (!match.length) return 'No deliveries recorded between these two players' + suffix + '.'
      const stats = tally(match.filter((b) => b.legal))
      return (
        match[0].batter +
        ' against ' +
        match[0].bowler +
        ' — ' +
        plural(stats.runs, 'run') +
        ' off ' +
        plural(stats.balls, 'ball') +
        ', ' +
        plural(stats.wickets, 'dismissal') +
        suffix +
        '.'
      )
    }
    return players.map((p) => playerLine(p, s, rows, bowling, metrics, range)).join(' ')
  }
  if (intent !== 'stats') return refusal
  const stats = tally(rows)
  if (!range) {
    for (const key of ['runs', 'wickets', 'extras']) stats[key] = cards.reduce((n, c) => n + c[key], 0)
    for (const key of ['fours', 'sixes'])
      stats[key] = cards.flatMap((c) => c.batters).reduce((n, p) => n + p[key], 0)
    stats.boundaries = stats.fours + stats.sixes
  }
  const requested = metrics.filter((m) => m !== 'balls' && m !== 'runs')
  if (!requested.length)
    return (
      card.team +
      ' scored ' +
      plural(stats.runs, 'run') +
      ' and lost ' +
      plural(stats.wickets, 'wicket') +
      suffix +
      '.'
    )
  if (metric === 'wickets' && requested.length === 1) {
    if (cards.length > 1) return plural(stats.wickets, 'wicket') + ' across both innings.'
    const subject = bowling ? teams.find((t) => t.name !== card.team).name : card.team
    return (
      subject +
      (bowling ? ' have taken ' : ' have lost ') +
      plural(stats.wickets, 'wicket') +
      suffix +
      '.'
    )
  }
  if (requested.some((k) => stats[k] == null)) return refusal
  const prefix =
    cards.length === 1 && (team || metric === 'extras')
      ? (bowling ? teams.find((t) => t.name !== card.team).name : card.team) + ' have '
      : ''
  return prefix + requested.map((k) => describe(k, stats[k])).join(' and ') + suffix + '.'
}

function chase(s) {
  if (s.result) return s.result + '.'
  if (!s.cards[0].ended) return 'The target will be set when India finish batting.'
  const target = s.cards[0].runs + 1
  const need = target - (s.cards[1]?.runs || 0)
  const left = 120 - (s.cards[1]?.legalBalls || 0)
  return (
    'Target ' +
    target +
    '. Australia need ' +
    plural(need, 'run') +
    ' from ' +
    plural(left, 'ball') +
    ' at ' +
    rate(need, left).toFixed(2) +
    ' runs per over.'
  )
}

export async function answer(model, s, last, question, balls = []) {
  const clauses = question
    .split(/[?;]+|\b(?:and|also|plus)\s+(?=who|how|what|which|when)/i)
    .map(normalize)
    .filter(Boolean)
  if (!clauses.length || clauses.length > 4) return refusal
  const results = []
  for (const clause of clauses) {
    const events = !balls.length && last && topics.latest.test(clause) ? [last] : balls
    results.push(await resolve(model, s, events, clause))
  }
  return [...new Set(results)].join(' ')
}
