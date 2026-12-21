/**
 * Curated open-license films.
 *
 * Every entry below points at a real Internet Archive item that hosts a film
 * released under a Creative Commons license by the Blender Foundation / Blender
 * Studio. `src/lib/providers/archive.ts` enriches these seeds with live item
 * metadata and resolves the playback files from the item's file list.
 */

export interface OpenFilmSeed {
  archiveId: string;
  slug: string;
  title: string;
  year: number;
  creator: string;
  license: string;
  licenseUrl: string;
  runtimeMinutes: number;
  genres: string[];
  format: string;
  summary: string;
  tagline: string;
  posterFile?: string;
  backdropFile?: string;
  videoFiles: Array<{ file: string; quality: string; note?: string }>;
  subtitleFiles?: Array<{ file: string; lang: string; label: string }>;
  /** Editorial collections. Playback and metadata still come from the live item. */
  collections: {
    trending: number;
    popular: number;
    recent: number;
  };
  /** Marks the entries that can lead the homepage hero on movie days. */
  hero?: boolean;
}

export const OPEN_FILM_SEEDS: OpenFilmSeed[] = [
  {
    archiveId: 'Sintel',
    slug: 'sintel',
    title: 'Sintel',
    year: 2010,
    creator: 'Blender Foundation',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
    runtimeMinutes: 15,
    genres: ['Fantasy', 'Adventure', 'Animation'],
    format: 'Open film',
    tagline: 'A lone hunter crosses a broken world for the dragon she raised.',
    summary:
      'A young woman named Sintel searches a harsh, mythic landscape for the dragon hatchling she nursed back to health. Her journey turns into a test of loyalty, loss, and the stories we tell ourselves to keep walking.',
    posterFile: 'Poster.jpg',
    backdropFile: 'Poster.jpg',
    videoFiles: [
      { file: 'sintel-2048-stereo_512kb.mp4', quality: '1080p', note: 'Lighter file' },
      { file: 'sintel-2048-stereo.mp4', quality: '1080p', note: 'Full quality' },
    ],
    collections: { trending: 1, popular: 1, recent: 6 },
    hero: true,
  },
  {
    archiveId: 'sprite-fright',
    slug: 'sprite-fright',
    title: 'Sprite Fright',
    year: 2021,
    creator: 'Blender Studio',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    runtimeMinutes: 10,
    genres: ['Horror', 'Comedy', 'Animation'],
    format: 'Open film',
    tagline: 'A woodland camping trip goes badly, beautifully wrong.',
    summary:
      'A group of teenagers hikes into a forest with a dark secret. What starts as a loud, careless weekend quickly becomes a brightly colored, sharp-toothed horror comedy.',
    backdropFile: 'sprite-fright.thumbs/Sprite Fright - Open Movie by Blender Studio-804p_000541.jpg',
    videoFiles: [{ file: 'Sprite Fright - Open Movie by Blender Studio-804p.mp4', quality: '804p' }],
    collections: { trending: 2, popular: 5, recent: 2 },
    hero: true,
  },
  {
    archiveId: 'Tears-of-Steel',
    slug: 'tears-of-steel',
    title: 'Tears of Steel',
    year: 2012,
    creator: 'Blender Foundation',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
    runtimeMinutes: 12,
    genres: ['Sci-Fi', 'Action', 'Animation'],
    format: 'Open film',
    tagline: 'A future Amsterdam remembers a war it cannot win alone.',
    summary:
      'In a ruined future Amsterdam, a small team of scientists and soldiers tries to recreate a moment from the past. Their last hope is a memory, a rooftop, and the woman at the center of both.',
    posterFile: 'tos-poster.jpg',
    backdropFile: 'tos-poster.jpg',
    videoFiles: [
      { file: 'tears_of_steel_720p.mp4', quality: '720p' },
      { file: 'tears_of_steel_1080p.mp4', quality: '1080p' },
    ],
    collections: { trending: 3, popular: 3, recent: 8 },
    hero: true,
  },
  {
    archiveId: 'CosmosLaundromatFirstCycle',
    slug: 'cosmos-laundromat',
    title: 'Cosmos Laundromat: First Cycle',
    year: 2015,
    creator: 'Blender Foundation',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    runtimeMinutes: 12,
    genres: ['Drama', 'Comedy', 'Animation'],
    format: 'Open film',
    tagline: 'A suicidal sheep is offered the gift of a lifetime.',
    summary:
      'On a desolate island, a lonely sheep named Franck meets a salesman with an impossible offer. The fine print sends him somewhere far stranger than he expected.',
    backdropFile: 'CosmosLaundromatFirstCycle.thumbs/Cosmos Laundromat - First Cycle (1080p)_000195.jpg',
    videoFiles: [{ file: 'Cosmos Laundromat - First Cycle (1080p).mp4', quality: '1080p' }],
    subtitleFiles: [
      { file: 'CosmosLaundromat-FirstCycle1080p.en.srt', lang: 'en', label: 'English' },
      { file: 'CosmosLaundromat-FirstCycle1080p.es.srt', lang: 'es', label: 'Español' },
      { file: 'CosmosLaundromat-FirstCycle1080p.fr.srt', lang: 'fr', label: 'Français' },
      { file: 'CosmosLaundromat-FirstCycle1080p.it.srt', lang: 'it', label: 'Italiano' },
    ],
    collections: { trending: 4, popular: 7, recent: 9 },
    hero: true,
  },
  {
    archiveId: 'BigBuckBunny_124',
    slug: 'big-buck-bunny',
    title: 'Big Buck Bunny',
    year: 2008,
    creator: 'Blender Foundation',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
    runtimeMinutes: 10,
    genres: ['Comedy', 'Animation', 'Family'],
    format: 'Open film',
    tagline: 'A gentle giant of a rabbit has had enough.',
    summary:
      'A well-tempered rabbit enjoys a sunny morning until three forest bullies ruin it. When his patience runs out, the meadow becomes the stage for a patient, playful revenge.',
    backdropFile: 'BigBuckBunny_124.thumbs/Content/big_buck_bunny_720p_surround_000405.jpg',
    videoFiles: [{ file: 'Content/big_buck_bunny_720p_surround.mp4', quality: '720p' }],
    collections: { trending: 5, popular: 2, recent: 12 },
  },
  {
    archiveId: 'coffee-run',
    slug: 'coffee-run',
    title: 'Coffee Run',
    year: 2020,
    creator: 'Blender Animation Studio',
    license: 'CC BY-ND 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-nd/4.0/',
    runtimeMinutes: 3,
    genres: ['Animation', 'Comedy', 'Short'],
    format: 'Open short',
    tagline: 'One cup, one city, no time to slow down.',
    summary:
      'A caffeine-fueled dash through a shifting city, drawn in a loose, vivid style. A short, fast-paced film about the little rituals that keep us moving.',
    backdropFile: 'coffee-run.thumbs/Coffee Run_000121.jpg',
    videoFiles: [{ file: 'Coffee Run.mp4', quality: '1080p' }],
    collections: { trending: 6, popular: 9, recent: 4 },
  },
  {
    archiveId: 'spring_blenderopenmovie',
    slug: 'spring',
    title: 'Spring',
    year: 2019,
    creator: 'Blender Foundation',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    runtimeMinutes: 8,
    genres: ['Fantasy', 'Animation', 'Family'],
    format: 'Open film',
    tagline: 'A shepherd girl and her dog face the last snow of winter.',
    summary:
      'A young shepherd and her faithful dog climb into the mountains to wake the spirit of spring. A hand-drawn-looking fable about nature, courage, and the turning of the seasons.',
    backdropFile: 'spring_blenderopenmovie.thumbs/Spring - Blender Open Movie - YouTube_000057.jpg',
    videoFiles: [{ file: 'Spring - Blender Open Movie - YouTube.mp4', quality: '1080p' }],
    collections: { trending: 7, popular: 6, recent: 10 },
    hero: true,
  },
  {
    archiveId: 'charge-blender-open-movie-1608p',
    slug: 'charge',
    title: 'Charge',
    year: 2022,
    creator: 'Blender Studio',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    runtimeMinutes: 4,
    genres: ['Sci-Fi', 'Animation', 'Short'],
    format: 'Open short',
    tagline: 'A salvage pilot finds something worth holding onto.',
    summary:
      'A grizzled scavenger works a quiet corner of a vast machine world. When a small discovery interrupts the routine, he has to decide what kind of future he wants to power.',
    backdropFile: 'charge-blender-open-movie-1608p.thumbs/Charge - Blender Open Movie 1608p_000087.jpg',
    videoFiles: [{ file: 'Charge - Blender Open Movie 1608p.mp4', quality: '1608p' }],
    collections: { trending: 8, popular: 8, recent: 3 },
  },
  {
    archiveId: 'agent327operationbarbershop',
    slug: 'agent-327',
    title: 'Agent 327: Operation Barbershop',
    year: 2017,
    creator: 'Blender Animation Studio',
    license: 'CC BY-ND 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-nd/4.0/',
    runtimeMinutes: 4,
    genres: ['Action', 'Comedy', 'Animation'],
    format: 'Open short',
    tagline: 'A routine haircut, if the barber ever picks up the scissors.',
    summary:
      'Dutch secret agent Agent 327 walks into a barbershop and into a very deliberate kind of trouble. A slapstick teaser with immaculate timing and a lot of tiny gadgets.',
    backdropFile: 'poster2.jpg',
    videoFiles: [
      { file: 'agent327-1080.mp4', quality: '1080p' },
      { file: 'agent327.mp4', quality: '720p · lighter' },
    ],
    collections: { trending: 9, popular: 10, recent: 7 },
  },
  {
    archiveId: 'hero_20260106',
    slug: 'hero',
    title: 'Hero',
    year: 2018,
    creator: 'Blender Studio / Daniel Martinez Lara',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    runtimeMinutes: 4,
    genres: ['Animation', 'Drama', 'Short'],
    format: 'Open short',
    tagline: 'A quiet lesson drawn in grease pencil and nerve.',
    summary:
      'Made with Blender’s Grease Pencil tools, this hand-drawn short follows a determined character through a small, expressive story about movement and persistence.',
    backdropFile: 'hero_20260106.thumbs/hero_000211.jpg',
    videoFiles: [{ file: 'hero.mp4', quality: '1080p' }],
    collections: { trending: 10, popular: 11, recent: 1 },
  },
  {
    archiveId: 'wing_it',
    slug: 'wing-it',
    title: 'Wing It!',
    year: 2023,
    creator: 'Blender Studio / Rik Schutte',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    runtimeMinutes: 4,
    genres: ['Comedy', 'Sci-Fi', 'Animation'],
    format: 'Open short',
    tagline: 'An uptight engineer gets an unwelcome co-pilot.',
    summary:
      'An engineer who likes things exactly as planned receives an enthusiastic visitor with other ideas. Both end up inside an out-of-control space shuttle, which is one way to start a friendship.',
    backdropFile: 'wing_it.thumbs/wing_it_000233.jpg',
    videoFiles: [{ file: 'wing_it.mp4', quality: '1080p' }],
    collections: { trending: 11, popular: 12, recent: 5 },
  },
  {
    archiveId: 'ElephantsDream',
    slug: 'elephants-dream',
    title: 'Elephants Dream',
    year: 2006,
    creator: 'Orange Open Movie Project Studio',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
    runtimeMinutes: 11,
    genres: ['Sci-Fi', 'Fantasy', 'Animation'],
    format: 'Open film',
    tagline: 'Two strangers, one impossible machine, and a world that keeps rearranging.',
    summary:
      'Proog leads the skeptical Emo through a strange mechanical world that seems to shift around them. The first Blender open movie is a surreal argument about imagination and control.',
    backdropFile: 'ElephantsDream.thumbs/ed_hd_000510.jpg',
    videoFiles: [
      { file: 'ed_hd_512kb.mp4', quality: '720p', note: 'Lighter file' },
      { file: 'ed_hd.mp4', quality: '720p', note: 'Full quality' },
    ],
    collections: { trending: 12, popular: 4, recent: 11 },
  },
  {
    archiveId: 'CaminandesLlamigos',
    slug: 'caminandes-llamigos',
    title: 'Caminandes 3: Llamigos',
    year: 2016,
    creator: 'Blender Foundation',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
    runtimeMinutes: 3,
    genres: ['Comedy', 'Animation', 'Family'],
    format: 'Open short',
    tagline: 'Koro the llama meets winter, and a very persistent penguin.',
    summary:
      'Food is scarce in a snowy Patagonia. Koro the llama and Oti the penguin discover that sharing the last bite is harder, and funnier, than it sounds.',
    backdropFile: 'CaminandesLlamigos.thumbs/Caminandes_ Llamigos-1080p_000117.jpg',
    videoFiles: [{ file: 'Caminandes_ Llamigos-1080p.mp4', quality: '1080p' }],
    collections: { trending: 13, popular: 13, recent: 13 },
  },
];

export const OPEN_FILM_BY_ID = new Map(OPEN_FILM_SEEDS.map((seed) => [`ia-${seed.archiveId}`, seed]));
