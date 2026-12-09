export interface DiffFixture {
  readonly id: string;
  readonly category: string;
  readonly description: string;
  readonly olderDate?: string;
  readonly newerDate?: string;
  readonly expectedElapsed?: string;
  readonly olderText: string;
  readonly newerText: string;
  readonly expectations?: {
    readonly identical?: boolean;
    readonly minUnchangedWords?: number;
    readonly maxUnchangedWords?: number;
    readonly expectedAddedWords?: number;
    readonly expectedRemovedWords?: number;
    readonly expectedUnchangedWords?: number;
    readonly expectedChangeRatio?: number;
  };
}

/**
 * 22 diverse reference fixture pairs for Acceptance Test C2 covering:
 * - Political position reversals (including Sen. Calloway's 2021 vs 2024 quotes)
 * - Amended legislative bill clauses and statutory markups
 * - Book edition revisions
 * - Punctuation-only changes
 * - Identical texts, completely different texts, empty strings
 * - Case-only changes, repeated words, multiline paragraphs
 * - Quotes, contractions, possessives, numeric/date/currency changes
 * - Hyphenated compounds, Unicode/legal symbols, whitespace & CRLF changes
 */
export const DIFF_FIXTURES: readonly DiffFixture[] = [
  {
    id: '01-calloway-rent-pricing-reversal',
    category: 'political-reversal',
    description:
      'Sen. Calloway 2021 floor statement opposing rent-pricing software vs 2024 interview reversing position',
    olderDate: '2021-04-12',
    newerDate: '2024-11-18',
    expectedElapsed: '3 yrs, 7 mos',
    olderText:
      'Algorithmic rent-pricing software allows corporate landlords to coordinate rent increases behind closed doors. I firmly oppose any carve-out that shields these pricing tools from state antitrust enforcement.',
    newerText:
      'Modern rent-pricing software helps property managers respond to shifting housing demand in real time. I firmly support a balanced carve-out that protects these pricing tools from overbroad state antitrust enforcement.',
    expectations: {
      minUnchangedWords: 14,
    },
  },
  {
    id: '02-calloway-zoning-position-shift',
    category: 'political-reversal',
    description: 'Sen. Calloway 2022 committee remarks vs 2024 radio interview on transit upzoning',
    olderDate: '2022-09-01',
    newerDate: '2024-11-05',
    expectedElapsed: '2 yrs, 2 mos',
    olderText:
      'Neighborhood character must come first, and state mandates forcing duplexes near transit stops undermine local control.',
    newerText:
      'Housing affordability must come first, and state standards allowing fourplexes near transit stops expand local opportunity.',
    expectations: {
      expectedUnchangedWords: 9,
    },
  },
  {
    id: '03-legislative-bill-clause-amendment',
    category: 'legislation',
    description: 'Amended rent stabilization bill clause changing annual cap and notice window',
    olderDate: '2023-02-14',
    newerDate: '2024-04-20',
    expectedElapsed: '1 yr, 2 mos',
    olderText:
      'Section 4(b): No landlord shall increase gross rental rates by more than 3.5% within any 12-month period without delivering 30 days written notice to the tenant.',
    newerText:
      'Section 4(b): No landlord shall increase gross rental rates by more than 5.0% plus regional CPI within any 12-month period without delivering 60 days written notice to the tenant and municipal registry.',
    expectations: {
      minUnchangedWords: 22,
    },
  },
  {
    id: '04-legislative-markup-redline',
    category: 'legislation',
    description: 'Statutory definition amendment adding exemptions and replacing enforcement agency',
    olderText:
      'For purposes of this Act, "covered housing provider" means any owner managing 10 or more residential units, enforceable exclusively by the Office of the Attorney General.',
    newerText:
      'For purposes of this Act, "covered housing provider" means any owner or third-party agent managing 25 or more residential units, excluding non-profit cooperatives, enforceable jointly by the Office of the Attorney General and municipal housing boards.',
    expectations: {
      minUnchangedWords: 20,
    },
  },
  {
    id: '05-book-edition-revision',
    category: 'book-revision',
    description: 'Urban economics monograph 1st edition vs 2nd edition empirical findings paragraph',
    olderDate: '2019-06-01',
    newerDate: '2023-10-15',
    expectedElapsed: '4 yrs, 4 mos',
    olderText:
      'Early municipal studies suggested that second-generation rent stabilization modestly reduced short-term turnover while leaving new multifamily construction largely unaffected across coastal metros.',
    newerText:
      'Recent longitudinal studies confirm that second-generation rent stabilization substantially reduced involuntary tenant displacement while leaving new multifamily construction statistically unchanged across major coastal metros.',
    expectations: {
      minUnchangedWords: 14,
    },
  },
  {
    id: '06-book-preface-clause-reorder',
    category: 'book-revision',
    description: 'Book preface revision with reordered clause and tightened prose',
    olderText:
      'When we began assembling these primary records in 2018, few observers expected automated leasing platforms to reshape mid-sized rental markets so rapidly.',
    newerText:
      'Few observers expected automated leasing platforms to reshape mid-sized rental markets so rapidly when we began assembling these primary records in 2018.',
    expectations: {
      minUnchangedWords: 12,
    },
  },
  {
    id: '07-punctuation-only-changes',
    category: 'punctuation-only',
    description: 'Punctuation-only edits: Oxford comma, quotes, semicolon, exclamation mark',
    olderText:
      'Tenants, advocates and researchers demanded transparency; the committee paused, reviewed the filings, and adjourned.',
    newerText:
      '"Tenants, advocates, and researchers demanded transparency." The committee paused—reviewed the filings—and adjourned!',
    expectations: {
      expectedAddedWords: 1, // "the" -> "The" is case-sensitive word change
      expectedRemovedWords: 1,
      expectedUnchangedWords: 13,
    },
  },
  {
    id: '08-pure-punctuation-zero-word-changes',
    category: 'punctuation-only',
    description: 'Strictly punctuation edits with zero word or case differences',
    olderText: 'Housing, transit, and schools—all three matter; do they not?',
    newerText: '"Housing, transit and schools: all three matter, do they not!"',
    expectations: {
      expectedAddedWords: 0,
      expectedRemovedWords: 0,
      expectedUnchangedWords: 10,
      expectedChangeRatio: 0,
    },
  },
  {
    id: '09-identical-texts',
    category: 'identical',
    description: 'Byte-for-byte identical primary-source transcript excerpt',
    olderDate: '2024-05-10',
    newerDate: '2024-05-10',
    expectedElapsed: 'Same day',
    olderText:
      'The subcommittee convened at 9:05 a.m. in Room 214 to hear sworn testimony regarding municipal eviction filings and notice compliance.',
    newerText:
      'The subcommittee convened at 9:05 a.m. in Room 214 to hear sworn testimony regarding municipal eviction filings and notice compliance.',
    expectations: {
      identical: true,
      expectedAddedWords: 0,
      expectedRemovedWords: 0,
      expectedChangeRatio: 0,
    },
  },
  {
    id: '10-completely-different-texts',
    category: 'completely-different',
    description: 'Two sentences with zero shared words or punctuation',
    olderText: 'Local tenants rallied outside City Hall demanding emergency eviction relief',
    newerText: 'Federal regulators approved revised mortgage underwriting guidelines yesterday afternoon',
    expectations: {
      expectedUnchangedWords: 0,
      expectedRemovedWords: 10,
      expectedAddedWords: 9,
      expectedChangeRatio: 1,
    },
  },
  {
    id: '11-empty-older-pure-insertion',
    category: 'empty-strings',
    description: 'Empty older text to populated newer text (pure insertion)',
    olderText: '',
    newerText: 'Newly filed addendum: all landlords must disclose third-party pricing vendors.',
    expectations: {
      expectedUnchangedWords: 0,
      expectedRemovedWords: 0,
      expectedAddedWords: 11,
      expectedChangeRatio: 1,
    },
  },
  {
    id: '12-empty-newer-pure-deletion',
    category: 'empty-strings',
    description: 'Populated older text to empty newer text (pure deletion)',
    olderText: 'This preliminary draft clause was withdrawn prior to floor debate.',
    newerText: '',
    expectations: {
      expectedUnchangedWords: 0,
      expectedRemovedWords: 10,
      expectedAddedWords: 0,
      expectedChangeRatio: 1,
    },
  },
  {
    id: '13-both-empty',
    category: 'empty-strings',
    description: 'Both older and newer texts are empty strings',
    olderText: '',
    newerText: '',
    expectations: {
      identical: true,
      expectedUnchangedWords: 0,
      expectedRemovedWords: 0,
      expectedAddedWords: 0,
      expectedChangeRatio: 0,
    },
  },
  {
    id: '14-case-changes',
    category: 'case-sensitivity',
    description: 'Title case vs sentence case edits (exact case-sensitive word diff)',
    olderText: 'The Municipal Rent Stabilization Act applies to All Qualified Units.',
    newerText: 'The municipal rent stabilization act applies to all qualified units.',
    expectations: {
      expectedUnchangedWords: 3, // The, applies, to
      expectedRemovedWords: 7,
      expectedAddedWords: 7,
    },
  },
  {
    id: '15-repeated-words-lcs-disambiguation',
    category: 'repeated-words',
    description: 'Heavily repeated words testing true LCS disambiguation',
    olderText: 'rent goes up and rent stays up when rent software sets rent every week',
    newerText: 'rent goes down and rent stays steady when fair software checks rent every month',
    expectations: {
      expectedUnchangedWords: 9,
      expectedRemovedWords: 5,
      expectedAddedWords: 5,
    },
  },
  {
    id: '16-multiline-paragraphs',
    category: 'multiline',
    description: 'Multi-paragraph public record with an inserted middle paragraph and blank lines',
    olderDate: '2024-01-10',
    newerDate: '2024-05-14',
    expectedElapsed: '4 mos',
    olderText: [
      'Paragraph 1: The housing board opened public comment on January 10.',
      '',
      'Paragraph 3: Final rules take effect ninety days after publication.',
    ].join('\n'),
    newerText: [
      'Paragraph 1: The housing board opened public comment on January 10.',
      '',
      'Paragraph 2: More than 420 residents submitted written testimony regarding algorithmic rent setting.',
      '',
      'Paragraph 3: Final rules take effect sixty days after publication.',
    ].join('\n'),
    expectations: {
      minUnchangedWords: 20,
    },
  },
  {
    id: '17-quotes-contractions-possessives',
    category: 'quotes-and-contractions',
    description: 'Straight & curly contractions, possessives, and single/double quoted phrases',
    olderText:
      "Sen. Calloway’s spokesperson said, \"We don't believe 'fair market' pricing hurts tenants' rights, and we won't back down.\"",
    newerText:
      "Sen. Calloway’s spokesperson clarified, \"We can't ignore 'fair market' software concerns affecting tenants' rights, so we'll review the bill.\"",
    expectations: {
      expectedUnchangedWords: 8,
    },
  },
  {
    id: '18-numeric-currency-date-changes',
    category: 'numeric-and-dates',
    description: 'Currency amounts, decimal percentages, unit counts, and ISO dates',
    olderDate: '2024-03-01',
    newerDate: '2024-03-13',
    expectedElapsed: '12 days',
    olderText:
      'Between 2021-04-12 and 2022-04-12, median two-bedroom rent rose from $1,200.50 to $1,380.75 (15.0% increase across 10,400 units).',
    newerText:
      'Between 2021-04-12 and 2024-11-18, median two-bedroom rent rose from $1,200.50 to $1,625.00 (35.4% increase across 12,850 units).',
    expectations: {
      minUnchangedWords: 12,
    },
  },
  {
    id: '19-hyphenated-compounds-and-dashes',
    category: 'compounds-and-dashes',
    description: 'Hyphenated compounds becoming unhyphenated or swapped, plus em-dashes',
    olderText:
      'State-level rent-pricing rules—particularly for long-term tenants—require clear year-over-year disclosure.',
    newerText:
      'City-level rent pricing rules—especially for long-term tenants—require audited year-over-year disclosure.',
    expectations: {
      minUnchangedWords: 9,
    },
  },
  {
    id: '20-whitespace-and-crlf-normalization',
    category: 'whitespace',
    description: 'Double spaces and CRLF line endings normalized to single spaces and LF',
    olderText: 'Line one  has extra   spaces.\r\nLine two uses CRLF.\r\nLine three stays.',
    newerText: 'Line one has extra spaces.\nLine two uses LF.\nLine three stays.',
    expectations: {
      expectedAddedWords: 1, // LF
      expectedRemovedWords: 1, // CRLF
      expectedUnchangedWords: 11,
    },
  },
  {
    id: '21-unicode-accents-and-legal-symbols',
    category: 'unicode',
    description: 'Accented proper nouns, section signs (§), currency symbols, and curly quotes',
    olderText:
      'Under § 42-104, Councilwoman René Álvarez proposed a café-district zoning overlay for “mixed-use” corridors.',
    newerText:
      'Under § 42-108, Councilwoman René Álvarez enacted a café-district zoning overlay for “transit-oriented” corridors.',
    expectations: {
      minUnchangedWords: 12,
    },
  },
  {
    id: '22-fair-use-excerpt-with-editorial-brackets',
    category: 'fair-use-excerpt',
    description: 'Fair-use book excerpt comparing original passage with bracketed/ellipsized citation',
    olderText:
      'As the commission concluded in its landmark report, opaque algorithmic pricing systems can replicate the economic effects of horizontal collusion even without direct communication among landlords.',
    newerText:
      'As the commission concluded [...], opaque algorithmic pricing systems [may] replicate the economic effects of horizontal collusion even without explicit communication among landlords.',
    expectations: {
      minUnchangedWords: 18,
    },
  },
];
