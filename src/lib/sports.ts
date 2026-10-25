export type SportTheme = {
  texture: string
  epithet: string
  surface: string
}

const THEMES: Record<string, SportTheme> = {
  snooker: { texture: 'texture-snooker', epithet: 'On the baize', surface: 'Baize' },
  darts: { texture: 'texture-darts', epithet: 'On the oche', surface: 'Oche' },
  cricket: { texture: 'texture-cricket', epithet: 'At the crease', surface: 'Crease' },
  'formula-1': { texture: 'texture-formula-1', epithet: 'On the grid', surface: 'Grid' },
  chess: { texture: 'texture-chess', epithet: 'At the board', surface: 'Board' },
}

export function sportTheme(slug: string): SportTheme {
  return THEMES[slug] ?? { texture: 'texture-default', epithet: 'Current form', surface: 'Form' }
}

export const LAUNCH_ORDER = ['snooker', 'darts', 'cricket', 'formula-1', 'chess']

export function launchOrder(slug: string): number {
  const index = LAUNCH_ORDER.indexOf(slug)
  return index === -1 ? 99 : index
}
