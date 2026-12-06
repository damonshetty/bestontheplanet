import { describe, expect, it, vi } from 'vitest'

import { runAlert } from '../../../scripts/calibration-alert.mjs'
import { FORECAST_DISCLAIMER } from '../forecasts/public'
import { publishCalibration } from './alert'

describe('alert dry run', () => {
  it('prints the committed issue body and does not call GitHub', async () => {
    const report = publishCalibration()
    const listOpen = vi.fn()
    const github = { create: vi.fn(), update: vi.fn() }
    const result = await runAlert({ dryRun: true, report, listOpen, github })
    expect(result.dryRun).toBe(true)
    expect(result.sent).toBe(false)
    expect(result.body.startsWith(FORECAST_DISCLAIMER)).toBe(true)
    expect(result.body).toContain('Brier:')
    expect(listOpen).not.toHaveBeenCalled()
    expect(github.create).not.toHaveBeenCalled()
    expect(github.update).not.toHaveBeenCalled()
  })

  it('sends the built body when a threshold is crossed and no issue is open', async () => {
    const report = publishCalibration()
    const listOpen = vi.fn(async () => [])
    const github = { create: vi.fn(async () => ({})), update: vi.fn() }
    const result = await runAlert({ dryRun: false, report, listOpen, github })
    if (report.alert) {
      expect(result.action).toBe('create')
      expect(github.create).toHaveBeenCalledWith({ title: report.issue.title, body: report.issue.body })
      expect(github.update).not.toHaveBeenCalled()
    } else {
      expect(result.action).toBe('skip')
      expect(github.create).not.toHaveBeenCalled()
    }
  })
})
