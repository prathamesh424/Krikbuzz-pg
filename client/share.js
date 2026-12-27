// Render locally on explicit request. No screenshot library or upload.
export async function scoreImage(state) {
  await document.fonts.ready
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1080
  const ctx = canvas.getContext('2d')
  const lime = '#bcf747',
    gray = '#c2cbd7',
    white = '#f5f7fc'
  const gradient = ctx.createLinearGradient(0, 0, 1080, 1080)
  gradient.addColorStop(0, '#192334')
  gradient.addColorStop(1, '#080a10')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 1080, 1080)
  function label(text, x, y, size, color = white, align = 'left') {
    ctx.font = '700 ' + size + 'px Manrope, sans-serif'
    ctx.textAlign = align
    ctx.fillStyle = color
    ctx.fillText(text, x, y, 920)
  }
  label('Krikbuzz Live', 76, 116, 49, lime)
  label('SIMULATED T20', 1000, 110, 26, gray, 'right')
  for (const i of [0, 1]) {
    const card = state.cards[i],
      y = 206 + i * 280
    ctx.fillStyle = '#1f2631'
    ctx.fillRect(76, y, 924, 244)
    ctx.fillStyle = i ? '#ffc963' : '#68b8ff'
    ctx.fillRect(76, y, 10, 244)
    label(i ? 'Australia' : 'India', 126, y + 100, 56)
    label(card ? card.overs + ' overs' : 'Yet to bat', 126, y + 171, 36, gray)
    label(card ? card.runs + '/' + card.wickets : '—', 958, y + 154, 100, white, 'right')
  }
  const current = state.cards.at(-1)
  label(
    state.result ||
      (state.innings === 2
        ? 'Australia need ' +
          (state.cards[0].runs + 1 - current.runs) +
          ' off ' +
          (120 - current.legalBalls) +
          ' balls'
        : 'Run rate ' + current.runRate.toFixed(2)),
    76,
    862,
    53,
    lime,
  )
  label('Match ' + state.cycle + '  /  Delivery ' + state.seq, 76, 982, 28, gray)
  label('krikbuzz-pg.vercel.app', 1000, 982, 28, gray, 'right')
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw Error('Image unavailable')
  return new File([blob], 'krikbuzz-' + state.seq + '.png', { type: blob.type })
}
