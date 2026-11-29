/**
 * Mobile Lighthouse budgets from the 28 Nov 2026 production measurement.
 *
 * Two simulated Slow 4G passes, form factor mobile, 412×823 @ 1.75x.
 * Licensed cricket and chess were loaded (1,027 ranked cricket places).
 *
 * The 0.90 floor rests on 6 medians of 3 printed by audit job 141155550206
 * (run 46201821211, head c8ff023, fictional seed). Those medians are
 * / 1.00, /about 1.00, /chess 1.00, /compare 1.00, /cricket 0.99
 * (samples 0.94, 0.99, 1.00), /methodology 1.00. The lowest is 0.99.
 * An earlier single sample (run 46194403069, job 141132246520) scored home
 * at 0.82, so the floor stays under the median and a median that falls to
 * 0.82 still fails.
 * Accessibility was 1 and best practices was 1. Heaviest total-byte-weight:
 * compare, 476946 bytes, measured locally.
 *
 * CI builds the fictional seed, which is lighter than this measurement, so a
 * page that grows past the heaviest measured page still fails.
 */
module.exports = {
  ci: {
    collect: {
      url: [
        'http://127.0.0.1:4317/',
        'http://127.0.0.1:4317/cricket',
        'http://127.0.0.1:4317/chess',
        'http://127.0.0.1:4317/about',
        'http://127.0.0.1:4317/methodology',
        'http://127.0.0.1:4317/compare',
      ],
      numberOfRuns: 3,
      settings: {
        formFactor: 'mobile',
        screenEmulation: {
          mobile: true,
          width: 412,
          height: 823,
          deviceScaleFactor: 1.75,
          disabled: false,
        },
        throttlingMethod: 'simulate',
        onlyCategories: ['performance', 'accessibility', 'best-practices'],
        chromeFlags: '--no-sandbox --headless=new',
      },
    },
    assert: {
      aggregationMethod: 'median',
      assertions: {
        'categories:performance': ['error', { minScore: 0.9 }],
        'categories:accessibility': ['error', { minScore: 1 }],
        'categories:best-practices': ['error', { minScore: 1 }],
        'total-byte-weight': ['error', { maxNumericValue: 476946 }],
      },
    },
    upload: {
      target: 'filesystem',
      outputDir: '.lighthouseci',
    },
  },
}
