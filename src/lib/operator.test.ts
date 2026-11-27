import { describe, expect, it } from 'vitest'

import { operatorEmail, operatorGuardProblems, operatorName } from './operator'

describe('operator identity', () => {
  it('treats missing and placeholder values as unset', () => {
    expect(operatorName({})).toBeNull()
    expect(operatorName({ OPERATOR_NAME: '  ' })).toBeNull()
    expect(operatorName({ OPERATOR_NAME: 'OPERATOR_NAME' })).toBeNull()
    expect(operatorName({ OPERATOR_NAME: 'Your Name' })).toBeNull()
    expect(operatorName({ OPERATOR_NAME: 'PLACEHOLDER' })).toBeNull()
    expect(operatorEmail({})).toBeNull()
    expect(operatorEmail({ OPERATOR_EMAIL: 'OPERATOR_EMAIL' })).toBeNull()
    expect(operatorEmail({ OPERATOR_EMAIL: 'you@example.com' })).toBeNull()
    expect(operatorEmail({ OPERATOR_EMAIL: 'placeholder@example.com' })).toBeNull()
    expect(operatorEmail({ OPERATOR_EMAIL: 'not-an-email' })).toBeNull()
  })

  it('returns real values when they are set', () => {
    expect(operatorName({ OPERATOR_NAME: 'Alex Taylor' })).toBe('Alex Taylor')
    expect(operatorEmail({ OPERATOR_EMAIL: 'alex@example.org' })).toBe('alex@example.org')
  })

  it('does not block a noindex build', () => {
    expect(operatorGuardProblems({})).toEqual([])
    expect(operatorGuardProblems({ SITE_NOINDEX: 'true' })).toEqual([])
  })

  it('fails a public build when the name or email is missing', () => {
    const pub = { SITE_NOINDEX: 'false' }
    expect(operatorGuardProblems(pub)).toEqual([
      'OPERATOR_NAME is unset or still a placeholder',
      'OPERATOR_EMAIL is unset or still a placeholder',
    ])
    expect(operatorGuardProblems({ ...pub, OPERATOR_NAME: 'Alex Taylor' })).toEqual([
      'OPERATOR_EMAIL is unset or still a placeholder',
    ])
    expect(
      operatorGuardProblems({ ...pub, OPERATOR_NAME: 'Alex Taylor', OPERATOR_EMAIL: 'alex@example.org' }),
    ).toEqual([])
  })
})
