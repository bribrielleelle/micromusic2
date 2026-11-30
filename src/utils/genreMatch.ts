import type { FeedPost } from '../types/hub';

export interface GenreDefinition {
  id: string;
  label: string;
  relatedTags: string[];
  keywords: string[];
}

export const FAVORITE_GENRE_OPTIONS: GenreDefinition[] = [
  {
    id: 'downtempo',
    label: 'Downtempo & Trip-Hop',
    relatedTags: [
      'downtempo',
      'trip-hop',
      'tape-loop',
      'broken-beat',
      'electronic',
      'dub',
      'late-night',
      'chill',
    ],
    keywords: ['downtempo', 'trip hop', 'trip-hop', 'tape', 'dub', 'chill', 'forss'],
  },
  {
    id: 'ambient-jazz',
    label: 'Ambient Jazz & Lo-Fi',
    relatedTags: [
      'ambient-jazz',
      'jazz',
      'rhodes',
      'lofi',
      'lo-fi',
      'ambient',
      'late-night',
      'study',
      'instrumental',
    ],
    keywords: ['ambient', 'jazz', 'rhodes', 'lofi', 'lo-fi', 'study', 'piano', 'sax'],
  },
  {
    id: 'electronic',
    label: 'Electronic & Synth',
    relatedTags: [
      'electronic',
      'synthwave',
      'synth-pop',
      'analog',
      'idm',
      'deep-house',
      'downtempo',
      'tape-loop',
    ],
    keywords: ['electronic', 'synth', 'analog', 'modular', 'idm', 'electro'],
  },
  {
    id: 'analog-vinyl',
    label: 'Analog & Vinyl Rips',
    relatedTags: [
      'analog',
      'vinyl-rip',
      'tape-loop',
      'dub',
      'deep',
      'ambient',
      'broken-beat',
    ],
    keywords: ['vinyl', 'analog', 'crate', 'b-side', 'cassette', 'tape', 'press'],
  },
  {
    id: 'deep-house',
    label: 'Deep House & Club',
    relatedTags: [
      'deep-house',
      'house',
      'garage',
      'electronic',
      'disco',
      'dub',
      'groove',
      'club',
    ],
    keywords: ['house', 'garage', 'club', 'disco', 'dance', 'bpm', 'mix'],
  },
  {
    id: 'hip-hop',
    label: 'Hip-Hop & Beats',
    relatedTags: [
      'hip-hop',
      'beats',
      'boom-bap',
      'broken-beat',
      'lofi',
      'jazz-hop',
      'soul',
      'rhodes',
    ],
    keywords: ['hip-hop', 'hip hop', 'rap', 'beat', 'boom bap', 'chop', 'sample'],
  },
  {
    id: 'indie',
    label: 'Indie & Alternative',
    relatedTags: [
      'indie',
      'alternative',
      'shoegaze',
      'dream-pop',
      'vinyl-rip',
      'acoustic',
      'rock',
    ],
    keywords: ['indie', 'shoegaze', 'dream', 'alt', 'guitar', 'folk', 'band'],
  },
  {
    id: 'rnb-soul',
    label: 'R&B & Neo-Soul',
    relatedTags: [
      'rnb',
      'neo-soul',
      'soul',
      'rhodes',
      'broken-beat',
      'late-night',
      'groove',
    ],
    keywords: ['r&b', 'rnb', 'soul', 'vocal', 'groove', 'velvet'],
  },
];

export function normalizeGenreKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getGenreDefinition(genre: string): GenreDefinition | null {
  const key = normalizeGenreKey(genre);
  return (
    FAVORITE_GENRE_OPTIONS.find(
      (g) => g.id === key || normalizeGenreKey(g.label) === key,
    ) ?? null
  );
}

export function getGenreDisplayLabel(genre: string): string {
  const found = getGenreDefinition(genre);
  if (found) return found.label;
  return genre
    .trim()
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function getRelatedTagsForGenre(genre: string): string[] {
  const def = getGenreDefinition(genre);
  if (def) return def.relatedTags;
  const key = normalizeGenreKey(genre);
  return key ? [key] : [];
}

export function scorePostForGenre(post: FeedPost, favoriteGenre: string): number {
  const clean = favoriteGenre.trim();
  if (!clean) return 0;

  const key = normalizeGenreKey(clean);
  const def = getGenreDefinition(clean);
  const relatedTags = def ? def.relatedTags : [key];
  const keywords = def
    ? def.keywords
    : clean
        .toLowerCase()
        .split(/[\s,&/+-]+/)
        .filter((w) => w.length >= 2);

  let score = 0;
  const lowerTags = post.tags.map((t) => t.toLowerCase());

  if (lowerTags.includes(key)) {
    score += 5;
  }

  for (const tag of lowerTags) {
    if (relatedTags.includes(tag)) {
      score += 3;
    } else if (keywords.some((kw) => tag.includes(kw))) {
      score += 2;
    }
  }

  const haystack = `${post.title} ${post.artistName}`.toLowerCase();
  for (const kw of keywords) {
    if (haystack.includes(kw)) {
      score += 1;
    }
  }

  return score;
}

export function filterPostsByFavoriteGenre(
  posts: FeedPost[],
  favoriteGenre: string,
): FeedPost[] {
  if (!favoriteGenre.trim()) return posts;
  return posts
    .map((post) => ({ post, score: scorePostForGenre(post, favoriteGenre) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.post);
}

export function inferFavoriteGenreFromSongs(
  songs: Array<{ title: string; artistName: string; genre?: string | null; tags: string[] }>,
): string {
  if (songs.length === 0) return 'downtempo';

  const scores = new Map<string, number>();
  for (const genreDef of FAVORITE_GENRE_OPTIONS) {
    let total = 0;
    for (const song of songs) {
      const songTags = song.tags.map((t) => t.toLowerCase());
      const songGenre = (song.genre ?? '').toLowerCase();
      const text = `${song.title} ${song.artistName} ${songGenre}`.toLowerCase();

      for (const rel of genreDef.relatedTags) {
        if (songTags.includes(rel)) total += 3;
        if (songGenre.includes(rel)) total += 3;
      }
      for (const kw of genreDef.keywords) {
        if (text.includes(kw)) total += 2;
      }
    }
    scores.set(genreDef.id, total);
  }

  let bestId = 'downtempo';
  let bestScore = 0;
  for (const [id, sc] of scores.entries()) {
    if (sc > bestScore) {
      bestScore = sc;
      bestId = id;
    }
  }

  if (bestScore === 0) {
    const firstGenre = songs.find((s) => s.genre?.trim())?.genre?.trim();
    if (firstGenre) return normalizeGenreKey(firstGenre) || 'downtempo';
    const firstTag = songs.find((s) => s.tags.length > 0)?.tags[0];
    if (firstTag) return firstTag;
  }

  return bestId;
}
