export type AllowedProvider = 'youtube' | 'soundcloud';

export interface OEmbedMetadata {
  provider: AllowedProvider;
  canonicalUrl: string;
  title: string;
  artistName: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

const SOUNDCLOUD_HOSTS = new Set([
  'soundcloud.com',
  'www.soundcloud.com',
  'm.soundcloud.com',
]);

export function validateAllowlistedMediaUrl(rawUrl: string): {
  provider: AllowedProvider;
  normalizedUrl: string;
} | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  if (YOUTUBE_HOSTS.has(host)) {
    const videoId = extractYouTubeIdStrict(parsed);
    if (!videoId) return null;
    return {
      provider: 'youtube',
      normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }

  if (SOUNDCLOUD_HOSTS.has(host)) {
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 2) return null;
    const cleanUrl = `https://soundcloud.com/${segments.join('/')}`;
    return {
      provider: 'soundcloud',
      normalizedUrl: cleanUrl,
    };
  }

  return null;
}

function extractYouTubeIdStrict(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  let candidate: string | null = null;

  if (host === 'youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
  } else if (parsed.searchParams.get('v')) {
    candidate = parsed.searchParams.get('v');
  } else {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const embedIdx = parts.indexOf('embed');
    if (embedIdx !== -1 && parts[embedIdx + 1]) {
      candidate = parts[embedIdx + 1];
    }
  }

  if (!candidate || !/^[a-zA-Z0-9_-]{6,20}$/.test(candidate)) {
    return null;
  }
  return candidate;
}

export async function fetchProviderOEmbed(
  rawUrl: string,
): Promise<OEmbedMetadata> {
  const validated = validateAllowlistedMediaUrl(rawUrl);
  if (!validated) {
    throw new Error('INVALID_MEDIA_URL');
  }

  // SSRF Guard: Only query hardcoded provider oEmbed endpoints with encoded URL
  const endpoint =
    validated.provider === 'youtube'
      ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(validated.normalizedUrl)}`
      : `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(validated.normalizedUrl)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Motion-Fan-Hub/1.0',
      },
    });

    if (!response.ok) {
      throw new Error('OEMBED_UNAVAILABLE');
    }

    const payload = (await response.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };

    const rawTitle = typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim()
      : 'Untitled Track';

    const rawAuthor =
      typeof payload.author_name === 'string' && payload.author_name.trim()
        ? payload.author_name.trim()
        : validated.provider === 'youtube'
          ? 'YouTube Creator'
          : 'SoundCloud Artist';

    const thumbnailUrl =
      typeof payload.thumbnail_url === 'string' &&
      payload.thumbnail_url.startsWith('https://')
        ? payload.thumbnail_url
        : null;

    return {
      provider: validated.provider,
      canonicalUrl: validated.normalizedUrl,
      title: rawTitle,
      artistName: rawAuthor,
      thumbnailUrl,
      durationSeconds: null,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export interface ResolvedPlaylistTrack {
  title: string;
  artistName: string;
  mediaUrl: string;
  provider: AllowedProvider;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  genre: string | null;
  tags: string[];
}

export interface ResolvedPlaylistResult {
  provider: AllowedProvider;
  canonicalUrl: string;
  playlistTitle: string;
  curatorName: string;
  coverUrl: string | null;
  tracks: ResolvedPlaylistTrack[];
  note: string | null;
}

export function validateAllowlistedPlaylistUrl(rawUrl: string): {
  provider: AllowedProvider;
  normalizedUrl: string;
  kind: 'playlist' | 'track';
} | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  if (YOUTUBE_HOSTS.has(host)) {
    const listId = parsed.searchParams.get('list');
    if (listId && /^[a-zA-Z0-9_-]{8,80}$/.test(listId)) {
      return {
        provider: 'youtube',
        normalizedUrl: `https://www.youtube.com/playlist?list=${listId}`,
        kind: 'playlist',
      };
    }
    const single = validateAllowlistedMediaUrl(rawUrl);
    return single ? { ...single, kind: 'track' } : null;
  }

  if (SOUNDCLOUD_HOSTS.has(host)) {
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length >= 3 && segments[1] === 'sets') {
      return {
        provider: 'soundcloud',
        normalizedUrl: `https://soundcloud.com/${segments.join('/')}`,
        kind: 'playlist',
      };
    }
    const single = validateAllowlistedMediaUrl(rawUrl);
    return single ? { ...single, kind: 'track' } : null;
  }

  return null;
}

function extractYouTubePlaylistTracksFromHtml(html: string): ResolvedPlaylistTrack[] {
  const tracks: ResolvedPlaylistTrack[] = [];
  const seenIds = new Set<string>();
  const marker = 'var ytInitialData = ';
  const startIdx = html.indexOf(marker);
  if (startIdx === -1) return tracks;

  const jsonStart = startIdx + marker.length;
  const scriptEnd = html.indexOf(';</script>', jsonStart);
  if (scriptEnd === -1) return tracks;

  try {
    const data = JSON.parse(html.slice(jsonStart, scriptEnd)) as unknown;
    const stack: unknown[] = [data];
    while (stack.length > 0 && tracks.length < 25) {
      const node = stack.pop();
      if (!node || typeof node !== 'object') continue;
      if (Array.isArray(node)) {
        for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
        continue;
      }
      const record = node as Record<string, unknown>;
      const renderer = record.playlistVideoRenderer as Record<string, unknown> | undefined;
      if (renderer && typeof renderer.videoId === 'string') {
        const videoId = renderer.videoId;
        if (!seenIds.has(videoId) && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
          seenIds.add(videoId);
          const titleRuns = (renderer.title as { runs?: Array<{ text?: string }> } | undefined)?.runs;
          const bylineRuns = (
            renderer.shortBylineText as { runs?: Array<{ text?: string }> } | undefined
          )?.runs;
          const title = titleRuns?.[0]?.text?.trim() || 'Untitled Track';
          const artistName = bylineRuns?.[0]?.text?.trim() || 'YouTube Creator';
          const lengthSeconds = Number(renderer.lengthSeconds);
          tracks.push({
            title,
            artistName,
            mediaUrl: `https://www.youtube.com/watch?v=${videoId}`,
            provider: 'youtube',
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            durationSeconds:
              Number.isFinite(lengthSeconds) && lengthSeconds > 0
                ? Math.round(lengthSeconds)
                : null,
            genre: null,
            tags: [],
          });
        }
      }
      for (const val of Object.values(record)) {
        if (val && typeof val === 'object') stack.push(val);
      }
    }
  } catch {
    // Ignore malformed HTML initial data
  }
  return tracks;
}

function extractSoundCloudSetTracksFromHtml(html: string): ResolvedPlaylistTrack[] {
  const tracks: ResolvedPlaylistTrack[] = [];
  const seenUrls = new Set<string>();

  const hydrationMarker = 'window.__sc_hydration = ';
  const hStart = html.indexOf(hydrationMarker);
  if (hStart !== -1) {
    const jsonStart = hStart + hydrationMarker.length;
    const hEnd = html.indexOf(';</script>', jsonStart);
    if (hEnd !== -1) {
      try {
        const hydration = JSON.parse(html.slice(jsonStart, hEnd)) as Array<{
          hydratable?: string;
          data?: { tracks?: Array<Record<string, unknown>> };
        }>;
        for (const entry of hydration) {
          if (entry?.hydratable === 'playlist' && Array.isArray(entry.data?.tracks)) {
            for (const trk of entry.data.tracks) {
              if (tracks.length >= 25) break;
              const title = typeof trk.title === 'string' ? trk.title.trim() : '';
              const permalink =
                typeof trk.permalink_url === 'string' ? trk.permalink_url.trim() : '';
              if (!title || !permalink.startsWith('https://soundcloud.com/')) continue;
              if (seenUrls.has(permalink)) continue;
              seenUrls.add(permalink);
              const userObj =
                trk.user && typeof trk.user === 'object'
                  ? (trk.user as Record<string, unknown>)
                  : null;
              const genre =
                typeof trk.genre === 'string' && trk.genre.trim() ? trk.genre.trim() : null;
              const durationMs = typeof trk.duration === 'number' ? trk.duration : 0;
              const artwork =
                typeof trk.artwork_url === 'string' && trk.artwork_url.startsWith('https://')
                  ? trk.artwork_url
                  : null;
              tracks.push({
                title,
                artistName:
                  (userObj && typeof userObj.username === 'string' && userObj.username) ||
                  'SoundCloud Artist',
                mediaUrl: permalink,
                provider: 'soundcloud',
                thumbnailUrl: artwork,
                durationSeconds: durationMs > 0 ? Math.round(durationMs / 1000) : null,
                genre,
                tags: genre ? [genre.toLowerCase().replace(/[^a-z0-9]+/g, '-')] : [],
              });
            }
          }
        }
      } catch {
        // Fallback below if hydration parse fails
      }
    }
  }

  return tracks;
}

export async function resolvePlaylistFromUrl(
  rawUrl: string,
): Promise<ResolvedPlaylistResult> {
  const validated = validateAllowlistedPlaylistUrl(rawUrl);
  if (!validated) {
    throw new Error('INVALID_PLAYLIST_URL');
  }

  if (validated.kind === 'track') {
    const single = await fetchProviderOEmbed(validated.normalizedUrl);
    return {
      provider: single.provider,
      canonicalUrl: single.canonicalUrl,
      playlistTitle: single.title,
      curatorName: single.artistName,
      coverUrl: single.thumbnailUrl,
      tracks: [
        {
          title: single.title,
          artistName: single.artistName,
          mediaUrl: single.canonicalUrl,
          provider: single.provider,
          thumbnailUrl: single.thumbnailUrl,
          durationSeconds: single.durationSeconds,
          genre: null,
          tags: [],
        },
      ],
      note: null,
    };
  }

  const oembedEndpoint =
    validated.provider === 'youtube'
      ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(validated.normalizedUrl)}`
      : `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(validated.normalizedUrl)}`;

  let playlistTitle =
    validated.provider === 'youtube' ? 'YouTube Playlist' : 'SoundCloud Playlist';
  let curatorName = validated.provider === 'youtube' ? 'YouTube Creator' : 'SoundCloud Curator';
  let coverUrl: string | null = null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const [oembedRes, pageRes] = await Promise.allSettled([
      fetch(oembedEndpoint, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'SONA-Fan-Hub/1.0' },
      }),
      fetch(validated.normalizedUrl, {
        signal: controller.signal,
        headers: {
          Accept: 'text/html',
          'User-Agent': 'Mozilla/5.0 (compatible; SONA-Fan-Hub/1.0)',
        },
      }),
    ]);

    if (oembedRes.status === 'fulfilled' && oembedRes.value.ok) {
      const meta = (await oembedRes.value.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      if (typeof meta.title === 'string' && meta.title.trim()) {
        playlistTitle = meta.title.trim();
      }
      if (typeof meta.author_name === 'string' && meta.author_name.trim()) {
        curatorName = meta.author_name.trim();
      }
      if (typeof meta.thumbnail_url === 'string' && meta.thumbnail_url.startsWith('https://')) {
        coverUrl = meta.thumbnail_url;
      }
    }

    let tracks: ResolvedPlaylistTrack[] = [];
    if (pageRes.status === 'fulfilled' && pageRes.value.ok) {
      const html = await pageRes.value.text();
      tracks =
        validated.provider === 'youtube'
          ? extractYouTubePlaylistTracksFromHtml(html)
          : extractSoundCloudSetTracksFromHtml(html);
    }

    return {
      provider: validated.provider,
      canonicalUrl: validated.normalizedUrl,
      playlistTitle,
      curatorName,
      coverUrl,
      tracks,
      note:
        tracks.length === 0
          ? 'Playlist metadata imported — add individual songs or track links below to list every song in your playlist.'
          : null,
    };
  } finally {
    clearTimeout(timeout);
  }
}

