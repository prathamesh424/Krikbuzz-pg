// The Hindi call uses the same delivery fields as the English feed.
export function hindi(ball, spoken = false) {
  const batter = spoken ? ball.batter.split(' ').at(-1) : ball.batter
  if (ball.wicket) return batter + ' आउट। ' + ball.bowler + ' को विकेट मिला।'
  if (ball.outcome === 'Wd') return 'वाइड गेंद। एक अतिरिक्त रन।'
  if (ball.outcome === 'Nb') return 'नो बॉल। एक अतिरिक्त रन।'
  const outcome = ['कोई रन नहीं', 'एक रन', 'दो रन', 'तीन रन', 'चौका', null, 'छक्का'][ball.runs]
  return (spoken ? batter : ball.bowler + ' से ' + batter + ' को') + ', ' + outcome + '।'
}
export function spokenResult(result) {
  const match = result.match(/^(India|Australia) won by (\d+) (runs|wickets)$/)
  if (!match) return 'मैच टाई हुआ।'
  return (
    (match[1] === 'India' ? 'भारत' : 'ऑस्ट्रेलिया') +
    ' ने ' +
    match[2] +
    (match[3] === 'runs' ? ' रन' : ' विकेट') +
    ' से मैच जीता।'
  )
}
