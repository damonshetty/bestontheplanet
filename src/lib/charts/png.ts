export function pngCaption(input: { title: string; demo: boolean }): string[] {
  return [
    'Best on the Planet',
    input.title,
    input.demo ? 'Fictional demonstration' : 'From logged results',
    'bestontheplanet.org',
  ]
}

export function pngFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `best-on-the-planet-${slug || 'chart'}.png`
}
