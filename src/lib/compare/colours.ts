/** Strokes that clear WCAG AA as text on the page background #100e0c. Dash is a second cue. */
export const COMPARE_COLOURS = [
  { id: 'brass', stroke: '#f0c14d', dash: '' },
  { id: 'blue', stroke: '#8ec8ff', dash: '7 4' },
  { id: 'salmon', stroke: '#ffb8aa', dash: '2 3' },
  { id: 'mint', stroke: '#b6f3cf', dash: '10 3 2 3' },
] as const

export const COMPARE_BACKGROUND = '#100e0c'

export function colourFor(index: number): (typeof COMPARE_COLOURS)[number] {
  return COMPARE_COLOURS[index % COMPARE_COLOURS.length]
}

function channel(value: number): number {
  const unit = value / 255
  return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
}

export function contrastRatio(foreground: string, background: string): number {
  const lum = (hex: string) => {
    const match = /^#([0-9a-f]{6})$/i.exec(hex)
    if (!match) throw new Error(`Expected a 6-digit colour, received "${hex}".`)
    const raw = match[1]
    const red = channel(Number.parseInt(raw.slice(0, 2), 16))
    const green = channel(Number.parseInt(raw.slice(2, 4), 16))
    const blue = channel(Number.parseInt(raw.slice(4, 6), 16))
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }
  const lighter = Math.max(lum(foreground), lum(background))
  const darker = Math.min(lum(foreground), lum(background))
  return (lighter + 0.05) / (darker + 0.05)
}
