// Use Devanagari in the spoken call so the Hindi voice can read it as one phrase.
const hindiSurnames = {
  Sharma: 'शर्मा',
  Gill: 'गिल',
  Kohli: 'कोहली',
  Yadav: 'यादव',
  Pant: 'पंत',
  Pandya: 'पांड्या',
  Jadeja: 'जडेजा',
  Patel: 'पटेल',
  Bumrah: 'बुमराह',
  Singh: 'सिंह',
  Head: 'हेड',
  Warner: 'वॉर्नर',
  Marsh: 'मार्श',
  Maxwell: 'मैक्सवेल',
  Stoinis: 'स्टोइनिस',
  David: 'डेविड',
  Wade: 'वेड',
  Cummins: 'कमिंस',
  Starc: 'स्टार्क',
  Zampa: 'ज़म्पा',
  Hazlewood: 'हेज़लवुड',
}

// The Hindi call uses the same delivery fields as the English feed.
export function hindi(ball, spoken = false) {
  if (ball.outcome === 'Wd') return 'वाइड गेंद। एक अतिरिक्त रन।'
  if (ball.outcome === 'Nb') return 'नो बॉल। एक अतिरिक्त रन।'
  if (ball.wicket && !spoken) return ball.batter + ' आउट। ' + ball.bowler + ' को विकेट मिला।'
  const outcome = ['कोई रन नहीं', 'एक रन', 'दो रन', 'तीन रन', 'चौका', null, 'छक्का'][ball.runs]
  if (!spoken) return ball.bowler + ' से ' + ball.batter + ' को, ' + outcome + '।'

  const surname = hindiSurnames[ball.batter.split(' ').at(-1)]
  if (ball.wicket) return surname ? 'विकेट। ' + surname + ' आउट।' : 'विकेट।'
  return surname ? outcome + ', ' + surname + ' के लिए।' : outcome + '।'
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
