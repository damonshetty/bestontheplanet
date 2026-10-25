/**
 * Home side for a men's international. "Tour of X" is decisive when X is playing.
 * Otherwise a city or venue needle must match exactly one of the two teams.
 * A World Cup match in a third country stays neutral.
 */

const TOUR_HOSTS: Record<string, string> = {
  afghanistan: 'Afghanistan',
  australia: 'Australia',
  bangladesh: 'Bangladesh',
  canada: 'Canada',
  england: 'England',
  india: 'India',
  ireland: 'Ireland',
  namibia: 'Namibia',
  nepal: 'Nepal',
  netherlands: 'Netherlands',
  'the netherlands': 'Netherlands',
  'new zealand': 'New Zealand',
  oman: 'Oman',
  pakistan: 'Pakistan',
  scotland: 'Scotland',
  'south africa': 'South Africa',
  'sri lanka': 'Sri Lanka',
  'united arab emirates': 'United Arab Emirates',
  uae: 'United Arab Emirates',
  'united states': 'United States of America',
  'united states of america': 'United States of America',
  usa: 'United States of America',
  'west indies': 'West Indies',
  'the west indies': 'West Indies',
  zimbabwe: 'Zimbabwe',
}

const PLACES: Record<string, string[]> = {
  Australia: [
    'melbourne',
    'sydney',
    'brisbane',
    'perth',
    'adelaide',
    'hobart',
    'canberra',
    'darwin',
    'cairns',
    'geelong',
    'gold coast',
    'gabba',
    'mcg',
    'scg',
    'waca',
    'optus',
    'manuka',
  ],
  Bangladesh: ['dhaka', 'chattogram', 'chittagong', 'sylhet', 'mirpur', 'fatullah'],
  England: [
    'london',
    'manchester',
    'birmingham',
    'nottingham',
    'leeds',
    'southampton',
    'chester-le-street',
    'durham',
    'cardiff',
    "lord's",
    'lords',
    'the oval',
    'edgbaston',
    'trent bridge',
    'headingley',
    'old trafford',
    'rose bowl',
    'bristol',
    'canterbury',
    'taunton',
    'hove',
    'chelmsford',
    'cardiff',
  ],
  India: [
    'ahmedabad',
    'mumbai',
    'delhi',
    'kolkata',
    'chennai',
    'bengaluru',
    'bangalore',
    'hyderabad',
    'pune',
    'indore',
    'ranchi',
    'dharamsala',
    'dharamshala',
    'nagpur',
    'visakhapatnam',
    'rajkot',
    'guwahati',
    'lucknow',
    'kanpur',
    'cuttack',
    'mohali',
    'chandigarh',
    'thiruvananthapuram',
    'trivandrum',
    'jaipur',
    'raipur',
    'dehradun',
    'bhubaneswar',
    'kochi',
    'wankhede',
    'eden gardens',
    'chinnaswamy',
    'chepauk',
  ],
  Ireland: ['dublin', 'malahide', 'belfast', 'stormont', 'clontarf', 'bready'],
  Namibia: ['windhoek'],
  Nepal: ['kathmandu', 'kirtipur', 'mulpani'],
  Netherlands: ['amstelveen', 'rotterdam', 'utrecht', 'voorburg', 'the hague'],
  'New Zealand': [
    'auckland',
    'wellington',
    'christchurch',
    'hamilton',
    'dunedin',
    'napier',
    'tauranga',
    'mount maunganui',
    'nelson',
    'basin reserve',
    'eden park',
    'hagley',
    'seddon',
    'bay oval',
  ],
  Oman: ['muscat', 'al amerat'],
  Pakistan: ['karachi', 'lahore', 'rawalpindi', 'multan', 'faisalabad', 'peshawar'],
  Scotland: ['edinburgh', 'aberdeen', 'glasgow'],
  'South Africa': [
    'cape town',
    'johannesburg',
    'centurion',
    'durban',
    'gqeberha',
    'port elizabeth',
    'potchefstroom',
    'bloemfontein',
    'paarl',
    'kimberley',
    'benoni',
    'wanderers',
    'kingsmead',
    'newlands',
  ],
  'Sri Lanka': ['colombo', 'galle', 'kandy', 'dambulla', 'hambantota', 'pallekele'],
  'United Arab Emirates': ['dubai', 'abu dhabi', 'sharjah'],
  'United States of America': [
    'lauderhill',
    'grand prairie',
    'dallas',
    'new york',
    'morrisville',
    'houston',
    'plantation',
    'florida',
  ],
  'West Indies': [
    'bridgetown',
    'kingston',
    'port of spain',
    'georgetown',
    'gros islet',
    'north sound',
    'basseterre',
    'antigua',
    'st lucia',
    'saint lucia',
    'st. lucia',
    'grenada',
    'dominica',
    "queen's park oval",
    'sabina',
    'kensington oval',
    'darren sammy',
    'brian lara',
    'providence',
  ],
  Zimbabwe: ['harare', 'bulawayo'],
  Canada: ['toronto', 'vancouver', 'king city'],
}

export function homeTeam(input: {
  eventName: string
  teams: string[]
  city?: string | null
  venue?: string | null
}): string | null {
  const fromTour = hostFromTour(input.eventName)
  if (fromTour && input.teams.includes(fromTour)) return fromTour
  const hay = `${input.city ?? ''} ${input.venue ?? ''}`.toLowerCase()
  if (!hay.trim()) return null
  const hits = input.teams.filter((team) => placeMatches(team, hay))
  return hits.length === 1 ? hits[0] : null
}

function hostFromTour(eventName: string): string | null {
  const match = /tour of (.+)$/i.exec(eventName.trim())
  if (!match) return null
  return TOUR_HOSTS[match[1].trim().toLowerCase()] ?? null
}

function placeMatches(team: string, hay: string): boolean {
  const needles = PLACES[team] ?? []
  if (needles.some((needle) => hay.includes(needle))) return true
  const name = team.toLowerCase()
  return name.length >= 8 && hay.includes(name)
}

export const ICC_FULL_MEMBERS = [
  'Afghanistan',
  'Australia',
  'Bangladesh',
  'England',
  'India',
  'Ireland',
  'New Zealand',
  'Pakistan',
  'South Africa',
  'Sri Lanka',
  'West Indies',
  'Zimbabwe',
] as const

const FULL = new Set<string>(ICC_FULL_MEMBERS)

export function isFullMember(team: string): boolean {
  return FULL.has(team)
}

export function cricketTier(eventName: string, teams: string[]): number {
  const name = eventName.toLowerCase()
  const major = /world cup|champions trophy|world test championship|asia cup/.test(name)
  const qualifier = /qualif|sub regional|league 2|challenger|continental cup/.test(name)
  if (major && !qualifier) return 5
  if (teams.every((team) => FULL.has(team))) return 4
  if (teams.some((team) => FULL.has(team))) return 3
  return 2
}
