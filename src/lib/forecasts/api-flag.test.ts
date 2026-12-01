import { describe, expect, it } from 'vitest'

import { forecastApiBase, forecastApiEnabled } from './api-flag'

const URL_KEY = 'NEXT_PUBLIC_' + 'FORECAST_API'

describe('hosted forecast API flag', () => {
  it('stays off unless the flag is exactly on and the address is an https origin', () => {
    expect(forecastApiEnabled({})).toBe(false)
    expect(forecastApiBase({})).toBe('')
    expect(forecastApiBase({ [URL_KEY]: 'https://ca-forecast.example.azurecontainerapps.io' })).toBe('')
    expect(forecastApiBase({ BOTP_FORECAST_API: 'true', [URL_KEY]: 'https://ca-forecast.example.azurecontainerapps.io' })).toBe('')
    expect(forecastApiBase({ BOTP_FORECAST_API: 'on' })).toBe('')
    expect(forecastApiBase({ BOTP_FORECAST_API: 'on', [URL_KEY]: 'http://ca-forecast.example' })).toBe('')
    expect(forecastApiBase({ BOTP_FORECAST_API: 'on', [URL_KEY]: 'https://user:secret@ca-forecast.example' })).toBe('')
    expect(forecastApiBase({ BOTP_FORECAST_API: 'on', [URL_KEY]: 'https://ca-forecast.example/forecasts' })).toBe('')
    expect(forecastApiBase({ BOTP_FORECAST_API: 'on', [URL_KEY]: 'https://ca-forecast.example.azurecontainerapps.io/' })).toBe(
      'https://ca-forecast.example.azurecontainerapps.io',
    )
  })
})
