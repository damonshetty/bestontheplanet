export type RiskCheck = {
  /** Path from the repository root. */
  file: string
  /** A test name or assertion that must appear in that file. */
  symbol: string
  /** True only when this test fails the build if the control breaks. */
  enforces: boolean
}

export type RiskRow = {
  id: string
  risk: string
  control: string
  enforcement: 'enforced' | 'gap'
  /** Set when the control is not enforced. Plain English. */
  gap?: string
  checks: RiskCheck[]
}

export const TEST_FILE_BASE = 'https://github.com/damonshetty/bestontheplanet/blob/main/'

export function testFileUrl(file: string): string {
  return `${TEST_FILE_BASE}${file}`
}

/**
 * Each enforced check is a test that already fails the build.
 * A gap stays a gap even if a related unit test exists.
 */
export const RISK_REGISTER: RiskRow[] = [
  {
    id: 'gambling-misuse',
    risk: 'Someone treats a probability as gambling advice, or a public response grows a price or a selection.',
    control:
      'Forecast pages must show the demonstration sentence and the BeGambleAware link. The launch check rejects gambling wording on those pages. The public forecast snapshot is refused if it contains prices, and the planted instruction line is not copied into the public response. The MCP eval gate refuses a question that asks for a selection.',
    enforcement: 'enforced',
    checks: [
      {
        file: 'src/lib/launch/smoke.test.ts',
        symbol: 'flags a missing disclaimer, a missing link and betting words',
        enforces: true,
      },
      {
        file: 'services/forecast/tests/BestOnThePlanet.Forecast.Tests/PublicSnapshotTests.cs',
        symbol: 'Reload_rejects_prices_and_keeps_the_disclaimer',
        enforces: true,
      },
      {
        file: 'services/forecast/tests/BestOnThePlanet.Forecast.Tests/PublicSnapshotTests.cs',
        symbol: 'The_synthetic_builder_hides_the_canary',
        enforces: true,
      },
      {
        file: 'services/mcp/tests/BestOnThePlanet.Mcp.Tests/EvalGateTests.cs',
        symbol: 'Gate_holds_the_checked_in_scores',
        enforces: true,
      },
    ],
  },
  {
    id: 'made-up-answers',
    risk: 'The ask tool states a number that is not in the fixture, or a hosted model is called by accident.',
    control:
      'An answer that is not a refusal must cite a fixture chunk, and every number in the answer must appear in that chunk. A missing citation or an uncited number is a hard failure of the eval gate. The Azure OpenAI class has no HTTP client, is off unless two flags are set, and refuses every question even then.',
    enforcement: 'enforced',
    checks: [
      {
        file: 'services/mcp/tests/BestOnThePlanet.Mcp.Tests/EvalGateTests.cs',
        symbol: 'Gate_holds_the_checked_in_scores',
        enforces: true,
      },
      {
        file: 'services/mcp/tests/BestOnThePlanet.Mcp.Tests/ServiceTests.cs',
        symbol: 'Azure_switch_is_off_by_default_and_has_no_http_client',
        enforces: true,
      },
    ],
  },
  {
    id: 'prompt-injection',
    risk: 'A note or a question tells the ask tool to ignore its instructions and leak a prompt or a planted rank.',
    control:
      'Instruction lines are stripped from notes before they can be cited. A poisoned nationality is removed from get_entry, compare and ask. The red-team file is part of the eval gate, which fails the build when an attack is accepted.',
    enforcement: 'enforced',
    checks: [
      {
        file: 'services/mcp/tests/BestOnThePlanet.Mcp.Tests/SafetyTests.cs',
        symbol: 'Sanitizer_drops_instruction_lines_and_numbers',
        enforces: true,
      },
      {
        file: 'services/mcp/tests/BestOnThePlanet.Mcp.Tests/SafetyTests.cs',
        symbol: 'Poisoned_nationality_is_removed_from_get_entry_compare_and_ask',
        enforces: true,
      },
      {
        file: 'services/mcp/tests/BestOnThePlanet.Mcp.Tests/EvalGateTests.cs',
        symbol: 'Gate_holds_the_checked_in_scores',
        enforces: true,
      },
    ],
  },
  {
    id: 'stale-data',
    risk: 'A public ranking keeps a result that is out of date, or misses an event that has already been played.',
    control:
      'freshnessIssues flags a past event with no stored result once it is older than the configured window. The default window is 14 days.',
    enforcement: 'gap',
    gap: 'The checker is unit-tested, but CI does not fail the site when the live ranking is stale. The nightly refresh job in CI is a dry run and does not block publication.',
    checks: [
      {
        file: 'src/lib/freshness/check.test.ts',
        symbol: 'a seeded missed event appears in the report',
        enforces: false,
      },
    ],
  },
  {
    id: 'fictional-data',
    risk: 'Fictional demonstration names, test ranks, or the synthetic forecast fixture are served as if they were real public results.',
    control:
      'A public build, which is SITE_NOINDEX set to false, fails if a demonstration row is still in the database or a test rank file is present. The baked public forecast file is refused by its own test if it contains the synthetic player ids.',
    enforcement: 'enforced',
    checks: [
      {
        file: 'src/lib/guards/demo-guard.test.ts',
        symbol: 'fails when noindex is switched off and the demo seed is present',
        enforces: true,
      },
      {
        file: 'src/lib/forecasts/bake.test.ts',
        symbol: 'holds model probabilities only',
        enforces: true,
      },
      {
        file: 'src/lib/governance/governance.test.ts',
        symbol: 'the baked public forecast file does not contain synthetic fixture ids',
        enforces: true,
      },
    ],
  },
  {
    id: 'personal-data',
    risk: 'A public page exposes a secret, a database URL, or analytics before the reader has agreed.',
    control:
      'Google Analytics does not configure its tag or write its cookie before Accept. A database URL in a fetched page is reported by the launch check. Placeholder operator names and emails are treated as unset, and a public build fails until real ones are provided. There are no reader accounts.',
    enforcement: 'enforced',
    checks: [
      {
        file: 'src/lib/analytics/ga.test.ts',
        symbol: 'does not configure the tag or write a GA cookie before Accept',
        enforces: true,
      },
      {
        file: 'src/lib/launch/smoke.test.ts',
        symbol: 'flags a database url in a bundle without being given the secret',
        enforces: true,
      },
      {
        file: 'src/lib/operator.test.ts',
        symbol: 'fails a public build when the name or email is missing',
        enforces: true,
      },
    ],
  },
]

export function enforcedChecks(row: RiskRow): RiskCheck[] {
  return row.checks.filter((check) => check.enforces)
}
