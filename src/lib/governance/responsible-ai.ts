export const RESPONSIBLE_AI_PATH = '/methodology/responsible-ai'
export const MODEL_CARDS_PATH = '/methodology/model-cards'

/** New public pages. indexable false keeps them noindex even under /methodology. */
export const GOVERNANCE_INDEXABLE = false as const

export const RESPONSIBLE_AI_SECTIONS: { heading: string; paragraphs: string[] }[] = [
  {
    heading: 'What this page is for',
    paragraphs: [
      'Best on the Planet publishes a draft current-form ranking and, separately, match probabilities. This page says what those systems are allowed to be used for, what they must not do, and how a problem gets to a person.',
      'The model cards list each live method and the measured scores. If a number has not been produced by a run in this repository, the card says “not yet measured”. Nothing on the cards is a guess.',
    ],
  },
  {
    heading: 'Guardrails',
    paragraphs: [
      'Probabilities are probabilities. A page that shows them also shows this sentence: “For demonstration only, not betting advice. 18+ if you gamble.” and a link to BeGambleAware. There is no price, no selection, and no link to a gambling company.',
      'The ask tool on the MCP server does not call a hosted model. It fills a fixed sentence from the fixture and cites that fixture. A number is allowed only when the same number is in the cited text. Notes are untrusted: lines that look like instructions are stripped.',
      'The forecast service that would answer over HTTP is a separate program. Its public snapshot serves one champion and refuses a file that contains prices. That service is not required for the pages on this site. The site reads a snapshot that was baked from files in the repository.',
      'Search engines are asked not to index this page. The indexing allowlist was not extended for it.',
    ],
  },
  {
    heading: 'Transparency',
    paragraphs: [
      'Each card names its inputs, the licence of each data source, the window that was scored, and the file, command, date and commit the figure came from. Cricket results in the backtest are from Cricsheet under the Open Data Commons Attribution Licence. Chess broadcast games and Wikidata identifiers are CC0. Wikidata is a lead, not a result.',
      'The ranking weights are still drafts. A forecast version is stored only when a held-out score clears a written bar, and a locked forecast is not edited afterwards.',
    ],
  },
  {
    heading: 'Human oversight',
    paragraphs: [
      'No outside reviewer is named in the repository. The operator is the person who can promote a forecast version or change a draft weight. The track stores the role and the date of a promotion. The .NET service stores its own promotion decision, including a refusal, and does not ask a person to sign it.',
      'Draft weights are not an approved ranking. Saying so on the method page is the current control. There is no second person who must agree before a weight changes.',
    ],
  },
  {
    heading: 'How to report a problem',
    paragraphs: [
      'If a score, a probability, a name or a source looks wrong, use the contact on the About page. Say which page, which person or match, and what you expected to see.',
      'Please do not send a password or anything you would not want kept in an ordinary inbox. This site has no reader accounts. A correction is a human job: the pages do not change themselves because someone writes in.',
    ],
  },
]
