/**
 * Mobile Lighthouse budgets from the 28 Nov 2026 production measurement.
 *
 * Two simulated Slow 4G passes, form factor mobile, 412×823 @ 1.75x.
 * Licensed cricket and chess were loaded (1,027 ranked cricket places).
 *
 * Local lowest performance was 0.99. On the GitHub runner, fictional seed:
 * - run 46193056981, one sample: home 0.98, chess 0.98
 * - run 46194403069, one sample: home 0.82 (job 141132246520)
 * - run 46195122636, median of three: every URL cleared 0.98 (job 141134469176)
 * The floor is 0.90. That is eight points under the lowest median this runner
 * has cleared, and it still fails a median that falls back to the 0.82 sample.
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
