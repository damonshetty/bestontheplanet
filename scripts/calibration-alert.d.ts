export function planIssue(input: {
  alert: boolean
  title: string
  body: string
  open: { number: number; title: string; body: string }[]
}): { action: string; reason?: string; number?: number; title: string; body: string }

export function runAlert(input: {
  dryRun: boolean
  report: { alert: boolean; issue: { title: string; body: string } }
  listOpen: () => Promise<{ number: number; title: string; body: string }[]>
  github: {
    create: (input: { title: string; body: string }) => Promise<unknown>
    update: (input: { number: number; body: string }) => Promise<unknown>
  }
}): Promise<{ dryRun: boolean; sent: boolean; action: string; title: string; body: string; number?: number }>
