import { isPublicBuild } from './guards/demo-guard'

type Env = Record<string, string | undefined>

const PLACEHOLDER_NAME = /^(operator_name|your name|your-name|replace-me|replace-with.*|tbd|todo|placeholder)$/i
const PLACEHOLDER_EMAIL =
  /^(operator_email|you@example\.com|your@email\.com|replace-me@.*|tbd@.*|todo@.*|placeholder@.*)$/i

function trimmed(env: Env, key: string): string {
  return env[key]?.trim() ?? ''
}

/** Operator's public name, or null if unset or still a placeholder. */
export function operatorName(env: Env = process.env): string | null {
  const value = trimmed(env, 'OPERATOR_NAME')
  if (!value || PLACEHOLDER_NAME.test(value)) return null
  return value
}

/** Operator's public contact email, or null if unset, placeholder, or not an email. */
export function operatorEmail(env: Env = process.env): string | null {
  const value = trimmed(env, 'OPERATOR_EMAIL')
  if (!value || PLACEHOLDER_EMAIL.test(value) || !value.includes('@') || value.includes(' ')) return null
  return value
}

/**
 * On a public build (SITE_NOINDEX exactly 'false'), the operator name and
 * contact email must be set to real values. Empty or placeholder values fail
 * the build so they can never go live.
 */
export function operatorGuardProblems(env: Env = process.env): string[] {
  if (!isPublicBuild(env)) return []
  const problems: string[] = []
  if (!operatorName(env)) problems.push('OPERATOR_NAME is unset or still a placeholder')
  if (!operatorEmail(env)) problems.push('OPERATOR_EMAIL is unset or still a placeholder')
  return problems
}
