import type { TownName } from '@/app/components/angel/gazaMap';

export type Report = {
  /** What happened, in our own words. Say only what the report itself says. */
  summary: string;
  source: string;
  /** Day it was published, as YYYY-MM-DD. */
  date: string;
  url: string;
};

/**
 * Reports about children in the places she walks past, shown under the story, newest first.
 * To add one: open it, check it is about children in that place in this war, then add an entry.
 * The order within a place does not matter.
 */
const TOWN_REPORTS: Record<TownName, Report[]> = {
  'Beit Hanoun': [
    {
      summary: 'Ahmed, four, loses his parents when their home is hit. After a second strike, his legs are amputated.',
      source: 'Reuters, in Arab News',
      date: '2023-11-15',
      url: 'https://www.arabnews.com/middle-east/4-year-old-gaza-boy-hit-twice-by-tragedy-2409536',
    },
    {
      summary: 'A strike kills 25 people from the Kahlout family. Rescuers say most were women and children.',
      source: 'Middle East Eye',
      date: '2024-12-10',
      url: 'https://www.middleeasteye.net/news/israeli-air-strike-wipes-out-25-family-members-gaza',
    },
  ],
  Jabalia: [
    {
      summary: 'More than 50 children are reported killed in two days.',
      source: 'UNICEF',
      date: '2024-11-02',
      url: 'https://www.unicef.org/press-releases/statement-unicef-executive-director-catherine-russell-deadly-weekend-attacks-north',
    },
    {
      summary: 'Thirteen children are among the dead when a house is bombed.',
      source: 'Al Jazeera',
      date: '2024-11-10',
      url: 'https://www.aljazeera.com/news/2024/11/10/israel-bombs-northern-gaza-house-killing-13-children-amid-ongoing-siege',
    },
    {
      summary: 'Seven children of the Khallah family are killed at home. The oldest was six.',
      source: 'Al Jazeera',
      date: '2024-12-21',
      url: 'https://www.aljazeera.com/news/2024/12/21/israel-kills-7-children-from-one-family-in-air-strike-on-gaza',
    },
  ],
  'Gaza City': [
    {
      summary: 'Hind Rajab, who had called for help from a car under fire, is found dead. Her mother mourns her.',
      source: 'NBC News',
      date: '2024-02-11',
      url: 'https://www.nbcnews.com/news/world/hind-rajab-gaza-girl-6-found-dead-trapped-israeli-fire-rcna138263',
    },
    {
      summary: 'Famine is confirmed. Child malnutrition in the city has risen fourfold since February.',
      source: 'UNICEF',
      date: '2025-08-22',
      url: 'https://www.unicef.org/press-releases/famine-confirmed-first-time-gaza',
    },
    {
      summary: 'Nearly one in five children screened in the city is acutely malnourished.',
      source: 'UNICEF',
      date: '2025-09-11',
      url: 'https://www.unicef.org/press-releases/devastating-rate-child-malnutrition-gaza-strip-august-surpasses-july-record',
    },
  ],
  'Deir al-Balah': [
    {
      summary: 'Nine children are reported killed while families queue for children’s nutrition supplies.',
      source: 'UNICEF',
      date: '2025-07-10',
      url: 'https://www.unicef.org/press-releases/statement-unicef-executive-director-catherine-russell-children-killed-during',
    },
  ],
  'Khan Younis': [
    {
      summary: 'Nine of a doctor’s ten children are killed in a strike.',
      source: 'PBS News',
      date: '2025-05-24',
      url: 'https://www.pbs.org/newshour/world/nine-of-a-doctors-10-children-are-killed-in-latest-israeli-strikes-in-gaza-health-officials-say',
    },
    {
      summary: 'Seven children are killed fetching water in nearby Al-Mawasi, where families had been told to go.',
      source: 'NBC News',
      date: '2025-09-03',
      url: 'https://www.nbcnews.com/world/gaza/children-killed-israeli-strike-getting-water-al-mawasi-palestinians-rcna228720',
    },
    {
      summary: 'During the ceasefire, a strike on a tent camp kills a father, his three children and three grandchildren.',
      source: 'NBC News',
      date: '2026-01-31',
      url: 'https://www.nbcnews.com/world/middle-east/israeli-strikes-kill-palestinians-rcna256864',
    },
  ],
  Rafah: [
    {
      summary: 'Eighteen children are among 22 people killed overnight.',
      source: 'AP, on PBS News',
      date: '2024-04-21',
      url: 'https://www.pbs.org/newshour/world/more-israeli-air-raids-in-rafah-kill-22-people-mostly-children-as-u-s-advances-aid-package',
    },
    {
      summary: 'Survivors describe the night a camp for displaced families burned, from a hospital treating wounded children.',
      source: 'Al Jazeera',
      date: '2024-05-27',
      url: 'https://www.aljazeera.com/features/2024/5/27/israel-attacked-rafah-at-night-all-the-people-burned',
    },
  ],
};

const GAZA_REPORTS: Report[] = [
  {
    summary: 'Children keep being killed during the ceasefire.',
    source: 'UNICEF',
    date: '2026-01-13',
    url: 'https://www.unicef.org/press-releases/during-gazas-ceasefire-children-keep-being-killed',
  },
  {
    summary: 'A year after the ceasefire was announced, more than 340 children are reported killed since.',
    source: 'UN News',
    date: '2026-10-16',
    url: 'https://news.un.org/en/story/2026/10/1168611',
  },
];

export const NEWS = [...Object.entries(TOWN_REPORTS), ['Across Gaza', GAZA_REPORTS] as const].map(
  ([place, reports]) => ({
    place,
    reports: [...reports].sort((first, second) => second.date.localeCompare(first.date)),
  }),
);
