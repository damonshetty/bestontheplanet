export function enabled(name: string): boolean {
  if (process.argv.includes('--enable')) return true
  console.log(`${name} did not run. Pass --enable. Nothing was fetched or written.`)
  return false
}

export function flag(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  if (index === -1) return undefined
  return process.argv[index + 1]
}
