/**
 * The closed destination vocabulary for `countries` fact values.
 *
 * Deliberately a FIXED LIST, not a text box. A `countries` FactValue is rendered verbatim
 * into shopper-visible copy ("We ship to " + value), so the names carry their own definite
 * article where English needs one — matching the convention in src/core/seed/facts.ts.
 *
 * A merchant picks from this list. They cannot type a destination, because a typed
 * destination is prose, and prose is exactly what the provenance rule forbids on the
 * authorization side of the editor.
 */

export interface DestinationGroup {
  region: string;
  names: string[];
}

export const DESTINATIONS: DestinationGroup[] = [
  {
    region: 'North America',
    names: [
      'the United States',
      'Puerto Rico',
      'Canada',
      'Mexico',
      'Guam',
      'the US Virgin Islands',
      'American Samoa',
    ],
  },
  {
    region: 'Europe',
    names: [
      'the United Kingdom',
      'Ireland',
      'France',
      'Germany',
      'Spain',
      'Portugal',
      'Italy',
      'the Netherlands',
      'Belgium',
      'Luxembourg',
      'Switzerland',
      'Austria',
      'Denmark',
      'Sweden',
      'Norway',
      'Finland',
      'Iceland',
      'Poland',
      'Czechia',
      'Greece',
    ],
  },
  {
    region: 'Asia-Pacific',
    names: [
      'Australia',
      'New Zealand',
      'Japan',
      'South Korea',
      'Singapore',
      'Hong Kong',
      'Taiwan',
      'Malaysia',
      'Thailand',
      'the Philippines',
      'Indonesia',
      'India',
      'Vietnam',
    ],
  },
  {
    region: 'Latin America',
    names: ['Brazil', 'Argentina', 'Chile', 'Colombia', 'Peru', 'Costa Rica', 'Panama'],
  },
  {
    region: 'Middle East & Africa',
    names: [
      'the United Arab Emirates',
      'Saudi Arabia',
      'Israel',
      'Qatar',
      'South Africa',
      'Kenya',
      'Morocco',
      'Egypt',
    ],
  },
];

export const ALL_DESTINATIONS: string[] = DESTINATIONS.flatMap((g) => g.names);

/** Currencies a `fee` value may be denominated in. Matches the renderer's symbol table. */
export const CURRENCIES = ['USD', 'CAD', 'AUD', 'GBP', 'EUR'] as const;
