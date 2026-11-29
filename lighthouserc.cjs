/**
 * Mobile Lighthouse budgets from the 28 Nov 2026 production measurement.
 *
 * Two simulated Slow 4G passes, form factor mobile, 412×823 @ 1.75x.
 * Licensed cricket and chess were loaded (1,027 ranked cricket places).
 *
 * The 0.90 floor rests on medians of 3 printed in the CI log. Audit job
 * 141163272462 (run 46204286283, head 460533f) scored home 0.74, 1.00, 1.00,
 * median 1.00. The other audit on that head (job 141163287708) scored home
 * 0.97, 0.99, 0.99, median 0.99, and chess 0.97. The 0.74 sample is why the
 * floor is not the median. A median that falls to 0.74 still fails.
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
