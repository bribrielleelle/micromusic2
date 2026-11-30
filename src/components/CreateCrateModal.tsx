import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  FolderPlus,
  ImagePlus,
  Link2,
  Music2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { FeedPost, HubCrate } from '../types/hub';
import type { UserPlaylist, UserPlaylistSong } from '../store/playlistStore';
import {
  FAVORITE_GENRE_OPTIONS,
  getRelatedTagsForGenre,
  inferFavoriteGenreFromSongs,
} from '../utils/genreMatch';

interface CreateCrateModalProps {
  isOpen: boolean;
  availablePosts: FeedPost[];
  canPersistToDb: boolean;
  onClose: () => void;
  onCreated: (
    playlist: Omit<UserPlaylist, 'id' | 'createdAt'> & { id?: string },
    options: { dbCrate?: HubCrate; filterFeedByGenre: boolean },
  ) => void;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function CreateCrateModal({
  isOpen,
  availablePosts,
  canPersistToDb,
  onClose,
  onCreated,
}: CreateCrateModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [coverPreviewError, setCoverPreviewError] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [isPublic, setIsPublic] = useState(true);

  const [playlistUrl, setPlaylistUrl] = useState('');
  const [resolvingUrl, setResolvingUrl] = useState(false);
  const [importNote, setImportNote] = useState<string | null>(null);

  const [songs, setSongs] = useState<Array<Omit<UserPlaylistSong, 'id'>>>([]);
  const [songTitle, setSongTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
  const [songLink, setSongLink] = useState('');

  const [favoriteGenre, setFavoriteGenre] = useState('downtempo');
  const [customGenre, setCustomGenre] = useState('');
  const [genreAutoDetected, setGenreAutoDetected] = useState(false);
  const [filterFeedByGenre, setFilterFeedByGenre] = useState(true);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const updateGenreIfAuto = (nextSongs: Array<Omit<UserPlaylistSong, 'id'>>) => {
    if (!genreAutoDetected && nextSongs.length > 0 && !customGenre.trim()) {
      const inferred = inferFavoriteGenreFromSongs(nextSongs);
      setFavoriteGenre(inferred);
    }
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please select a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Playlist cover image must be 5MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setUploadingCover(true);
      try {
        const res = await fetch('/api/media/upload', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl, folder: 'crate-covers' }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(payload?.error || 'Unable to upload playlist cover image.');
          return;
        }
        if (payload?.url) {
          setCoverUrl(payload.url);
          setCoverPreviewError(false);
        }
      } catch {
        setError('Network error uploading playlist cover image.');
      } finally {
        setUploadingCover(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleResolvePlaylistLink = async () => {
    const raw = playlistUrl.trim();
    if (!raw) return;
    setError(null);
    setImportNote(null);
    setResolvingUrl(true);

    try {
      const res = await fetch('/api/playlists/resolve', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playlistUrl: raw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Unable to resolve playlist link.');
        return;
      }

      if (!title.trim() && typeof data.playlistTitle === 'string') {
        setTitle(data.playlistTitle);
      }
      if (!coverUrl.trim() && typeof data.coverUrl === 'string') {
        setCoverUrl(data.coverUrl);
        setCoverPreviewError(false);
      }

      const importedTracks = Array.isArray(data.tracks)
        ? (data.tracks as Array<{
            title: string;
            artistName: string;
            mediaUrl: string;
            provider: 'youtube' | 'soundcloud';
            thumbnailUrl?: string | null;
            durationSeconds?: number | null;
            genre?: string | null;
            tags?: string[];
          }>)
        : [];

      if (importedTracks.length > 0) {
        const mapped: Array<Omit<UserPlaylistSong, 'id'>> = importedTracks.map((t) => ({
          title: t.title,
          artistName: t.artistName,
          mediaUrl: t.mediaUrl,
          provider: t.provider,
          genre: t.genre ?? null,
          tags: Array.isArray(t.tags) ? t.tags : [],
          thumbnailUrl: t.thumbnailUrl ?? null,
          durationSeconds: t.durationSeconds ?? 210,
        }));
        const nextSongs = [...songs];
        for (const item of mapped) {
          if (
            !nextSongs.some(
              (s) =>
                (item.mediaUrl && s.mediaUrl === item.mediaUrl) ||
                (s.title.toLowerCase() === item.title.toLowerCase() &&
                  s.artistName.toLowerCase() === item.artistName.toLowerCase()),
            )
          ) {
            nextSongs.push(item);
          }
        }
        setSongs(nextSongs);
        updateGenreIfAuto(nextSongs);
        setImportNote(`Imported ${importedTracks.length} song${importedTracks.length === 1 ? '' : 's'} from link.`);
      } else if (data.note) {
        setImportNote(data.note);
      }
    } catch {
      setError('Network error resolving playlist link.');
    } finally {
      setResolvingUrl(false);
    }
  };

  const handleAddManualSong = async () => {
    setError(null);
    const cleanLink = songLink.trim();

    if (cleanLink && !songTitle.trim()) {
      setResolvingUrl(true);
      try {
        const res = await fetch('/api/playlists/resolve', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trackUrls: [cleanLink] }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(data.tracks) && data.tracks[0]) {
          const t = data.tracks[0];
          const nextSongs: Array<Omit<UserPlaylistSong, 'id'>> = [
            ...songs,
            {
              title: t.title,
              artistName: t.artistName,
              mediaUrl: t.mediaUrl,
              provider: t.provider,
              genre: t.genre ?? null,
              tags: Array.isArray(t.tags) ? t.tags : [],
              thumbnailUrl: t.thumbnailUrl ?? null,
              durationSeconds: t.durationSeconds ?? 215,
            },
          ];
          setSongs(nextSongs);
          updateGenreIfAuto(nextSongs);
          setSongLink('');
          return;
        }
      } finally {
        setResolvingUrl(false);
      }
    }

    if (!songTitle.trim()) {
      setError('Enter a song title (or paste a valid SoundCloud/YouTube track URL).');
      return;
    }

    const activeGenre = customGenre.trim() || favoriteGenre;
    const provider: 'youtube' | 'soundcloud' = cleanLink.includes('youtu')
      ? 'youtube'
      : 'soundcloud';

    const nextSongs: Array<Omit<UserPlaylistSong, 'id'>> = [
      ...songs,
      {
        title: songTitle.trim(),
        artistName: songArtist.trim() || 'Independent Artist',
        mediaUrl: cleanLink || null,
        provider,
        genre: activeGenre,
        tags: getRelatedTagsForGenre(activeGenre).slice(0, 3),
        thumbnailUrl: null,
        durationSeconds: 220,
      },
    ];
    setSongs(nextSongs);
    updateGenreIfAuto(nextSongs);
    setSongTitle('');
    setSongArtist('');
    setSongLink('');
  };

  const handleToggleCatalogPost = (post: FeedPost) => {
    const exists = songs.some(
      (s) =>
        (s.mediaUrl && s.mediaUrl === post.mediaUrl) ||
        (s.title === post.title && s.artistName === post.artistName),
    );
    let nextSongs: Array<Omit<UserPlaylistSong, 'id'>>;
    if (exists) {
      nextSongs = songs.filter(
        (s) =>
          !(
            (s.mediaUrl && s.mediaUrl === post.mediaUrl) ||
            (s.title === post.title && s.artistName === post.artistName)
          ),
      );
    } else {
      nextSongs = [
        ...songs,
        {
          title: post.title,
          artistName: post.artistName,
          mediaUrl: post.mediaUrl,
          provider: post.provider,
          genre: post.tags[0] ?? null,
          tags: post.tags,
          thumbnailUrl: post.thumbnailUrl,
          durationSeconds: post.durationSeconds || 215,
        },
      ];
    }
    setSongs(nextSongs);
    updateGenreIfAuto(nextSongs);
  };

  const handleAutoDetectGenre = () => {
    if (songs.length === 0) {
      setImportNote('Add at least one song first to auto-detect its genre.');
      return;
    }
    const inferred = inferFavoriteGenreFromSongs(songs);
    setCustomGenre('');
    setFavoriteGenre(inferred);
    setGenreAutoDetected(false);
  };

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setCoverUrl('');
    setCoverPreviewError(false);
    setPlaylistUrl('');
    setImportNote(null);
    setSongs([]);
    setSongTitle('');
    setSongArtist('');
    setSongLink('');
    setFavoriteGenre('downtempo');
    setCustomGenre('');
    setGenreAutoDetected(false);
    setFilterFeedByGenre(true);
    setIsPublic(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const chosenGenre = (customGenre.trim() || favoriteGenre || 'downtempo').trim();

    try {
      let dbCrate: HubCrate | undefined;

      if (canPersistToDb) {
        const res = await fetch('/api/crates', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: title.trim(),
            description:
              description.trim() ||
              `Favorite genre: ${chosenGenre}`,
            coverUrl: coverUrl.trim() || undefined,
            isPublic,
          }),
        });

        const raw = await res.text();
        let data: { error?: string; crate?: HubCrate } = {};
        if (raw) {
          try {
            data = JSON.parse(raw);
          } catch {
            data = {};
          }
        }

        if (!res.ok) {
          setError(data?.error || `Failed to create playlist (HTTP ${res.status}).`);
          return;
        }

        dbCrate = data.crate;

        if (dbCrate) {
          const matchingFeedPostIds = new Set<string>();
          for (const song of songs) {
            const existingPost = availablePosts.find(
              (p) => song.mediaUrl && p.mediaUrl === song.mediaUrl,
            );
            if (existingPost) {
              matchingFeedPostIds.add(existingPost.id);
            } else if (song.mediaUrl) {
              const postRes = await fetch('/api/posts', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  mediaUrl: song.mediaUrl,
                  tags: song.tags.length > 0 ? song.tags : [chosenGenre],
                  crateId: dbCrate.id,
                }),
              });
              if (!postRes.ok) {
                // Keep playlist creation resilient even if a track URL oEmbed fails
              }
            }
          }

          for (const postId of matchingFeedPostIds) {
            await fetch('/api/crates/items', {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ crateId: dbCrate.id, postId }),
            });
          }
        }
      }

      onCreated(
        {
          id: dbCrate?.id,
          crateId: dbCrate?.id ?? null,
          title: title.trim(),
          description: description.trim() || null,
          coverUrl: coverUrl.trim() || null,
          favoriteGenre: chosenGenre,
          sourceUrl: playlistUrl.trim() || null,
          songs: songs.map((s, idx) => ({
            ...s,
            id: `song-${Date.now()}-${idx}`,
          })),
        },
        { dbCrate, filterFeedByGenre },
      );
      resetForm();
      onClose();
    } catch {
      setError('Network error while saving playlist.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1B18]/45 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-crate-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-[#DDD5C7] bg-[#FCF9F4] p-6 shadow-lg max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 border-b border-[#DDD5C7] pb-4">
          <div>
            <p className="text-xs font-medium text-[#B84A2E]">Playlist &amp; Genre Tuning</p>
            <h2
              id="create-crate-title"
              className="mt-1 font-display text-2xl font-semibold text-[#1F1B18]"
            >
              Add Your Playlist
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-[#5C534A] hover:text-[#1F1B18] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Import Playlist Link */}
          <div className="rounded-lg border border-[#DDD5C7] bg-[#F7F3EC] p-3.5 space-y-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#1F1B18]">
                Import from SoundCloud or YouTube Playlist Link (optional)
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={playlistUrl}
                  onChange={(e) => setPlaylistUrl(e.target.value)}
                  placeholder="https://soundcloud.com/.../sets/... or https://youtube.com/playlist?list=..."
                  className="flex-1 rounded-md border border-[#DDD5C7] bg-[#FCF9F4] px-3 py-2 text-xs text-[#1F1B18] focus:outline-none focus:border-[#B84A2E]"
                />
                <button
                  type="button"
                  disabled={resolvingUrl || !playlistUrl.trim()}
                  onClick={handleResolvePlaylistLink}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#1F1B18] text-xs font-semibold text-[#FCF9F4] hover:bg-[#B84A2E] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{resolvingUrl ? 'Importing...' : 'Import'}</span>
                </button>
              </div>
            </label>
            {importNote && (
              <p className="text-[11px] text-[#5C534A]">{importNote}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#1F1B18]">Playlist Title</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Late Night Rotation"
                className="w-full rounded-md border border-[#DDD5C7] bg-[#F7F3EC] px-3 py-2 text-sm text-[#1F1B18] focus:outline-none focus:border-[#B84A2E]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#1F1B18]">
                Description (optional)
              </span>
              <input
                type="text"
                maxLength={300}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Warm downtempo & tape loops"
                className="w-full rounded-md border border-[#DDD5C7] bg-[#F7F3EC] px-3 py-2 text-sm text-[#1F1B18] focus:outline-none focus:border-[#B84A2E]"
              />
            </label>
          </div>

          {/* Add Songs Section */}
          <div className="space-y-3 border-t border-[#DDD5C7] pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1F1B18]">
                Songs in This Playlist ({songs.length})
              </span>
              <span className="text-[11px] text-[#5C534A]">
                Add songs below or pick from SONA tracks
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={songTitle}
                onChange={(e) => setSongTitle(e.target.value)}
                placeholder="Song title"
                className="sm:col-span-4 rounded-md border border-[#DDD5C7] bg-[#F7F3EC] px-2.5 py-1.5 text-xs text-[#1F1B18] focus:outline-none focus:border-[#B84A2E]"
              />
              <input
                type="text"
                value={songArtist}
                onChange={(e) => setSongArtist(e.target.value)}
                placeholder="Artist name"
                className="sm:col-span-3 rounded-md border border-[#DDD5C7] bg-[#F7F3EC] px-2.5 py-1.5 text-xs text-[#1F1B18] focus:outline-none focus:border-[#B84A2E]"
              />
              <input
                type="url"
                value={songLink}
                onChange={(e) => setSongLink(e.target.value)}
                placeholder="Track URL (optional)"
                className="sm:col-span-3 rounded-md border border-[#DDD5C7] bg-[#F7F3EC] px-2.5 py-1.5 text-xs text-[#1F1B18] focus:outline-none focus:border-[#B84A2E]"
              />
              <button
                type="button"
                disabled={resolvingUrl}
                onClick={handleAddManualSong}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-md border border-[#DDD5C7] bg-[#EFE9DE] px-2.5 py-1.5 text-xs font-semibold text-[#1F1B18] hover:border-[#B84A2E] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>

            {availablePosts.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[11px] text-[#5C534A]">
                  Quick-add from SONA catalog:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {availablePosts.slice(0, 6).map((post) => {
                    const selected = songs.some(
                      (s) =>
                        (s.mediaUrl && s.mediaUrl === post.mediaUrl) ||
                        (s.title === post.title && s.artistName === post.artistName),
                    );
                    return (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() => handleToggleCatalogPost(post)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#B84A2E] text-[#FCF9F4]'
                            : 'bg-[#F7F3EC] border border-[#DDD5C7] text-[#1F1B18] hover:border-[#B84A2E]'
                        }`}
                      >
                        {selected ? '✓ ' : '+ '}
                        {post.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {songs.length > 0 && (
              <ul className="max-h-36 overflow-y-auto divide-y divide-[#DDD5C7] rounded-md border border-[#DDD5C7] bg-[#F7F3EC] px-3">
                {songs.map((song, idx) => (
                  <li
                    key={`${song.title}-${idx}`}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Music2 className="w-3.5 h-3.5 text-[#B84A2E] shrink-0" />
                      <span className="font-medium text-[#1F1B18] truncate">
                        {song.title}
                      </span>
                      <span className="text-[#5C534A] truncate">
                        · {song.artistName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSongs((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove ${song.title}`}
                      className="text-[#5C534A] hover:text-[#B84A2E] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Favorite Genre Selector */}
          <div className="space-y-2.5 border-t border-[#DDD5C7] pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1F1B18]">
                Your Favorite Genre (for Feed Filtering)
              </span>
              <button
                type="button"
                onClick={handleAutoDetectGenre}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B84A2E] hover:text-[#9E3D24] cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>Auto-detect from songs</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FAVORITE_GENRE_OPTIONS.map((g) => {
                const selected = !customGenre.trim() && favoriteGenre === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setCustomGenre('');
                      setFavoriteGenre(g.id);
                      setGenreAutoDetected(true);
                    }}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selected
                        ? 'bg-[#1F1B18] text-[#FCF9F4]'
                        : 'bg-[#F7F3EC] border border-[#DDD5C7] text-[#5C534A] hover:text-[#1F1B18]'
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              value={customGenre}
              onChange={(e) => {
                setCustomGenre(e.target.value);
                setGenreAutoDetected(true);
              }}
              placeholder="Or type another favorite genre (e.g. shoegaze, neo-soul, synthwave)..."
              className="w-full rounded-md border border-[#DDD5C7] bg-[#F7F3EC] px-3 py-1.5 text-xs text-[#1F1B18] focus:outline-none focus:border-[#B84A2E]"
            />
          </div>

          {/* Optional Cover Image */}
          <div className="space-y-2 border-t border-[#DDD5C7] pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#1F1B18]">
                Cover Image (optional, max 5MB)
              </span>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B84A2E] hover:text-[#9E3D24] cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{uploadingCover ? 'Uploading...' : 'Upload file'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploadingCover}
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="url"
                value={coverUrl}
                onChange={(e) => {
                  setCoverUrl(e.target.value);
                  setCoverPreviewError(false);
                }}
                placeholder="https://... or upload JPEG/PNG/WebP"
                className="flex-1 rounded-md border border-[#DDD5C7] bg-[#F7F3EC] px-3 py-1.5 text-xs text-[#1F1B18] focus:outline-none focus:border-[#B84A2E]"
              />
              {coverUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setCoverUrl('');
                    setCoverPreviewError(false);
                  }}
                  aria-label="Clear cover image"
                  className="p-2 rounded-md border border-[#DDD5C7] bg-[#F7F3EC] text-[#5C534A] hover:text-[#B84A2E] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {coverUrl.startsWith('https://') && (
              <div className="h-20 w-20 overflow-hidden rounded-lg border border-[#DDD5C7] bg-[#EFE9DE] flex items-center justify-center">
                {!coverPreviewError ? (
                  <img
                    src={coverUrl}
                    alt="Playlist cover preview"
                    referrerPolicy="no-referrer"
                    onError={() => setCoverPreviewError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-[11px] text-[#5C534A] px-2 text-center">
                    Preview unavailable
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2.5 text-xs text-[#1F1B18] cursor-pointer">
              <input
                type="checkbox"
                checked={filterFeedByGenre}
                onChange={(e) => setFilterFeedByGenre(e.target.checked)}
                className="accent-[#B84A2E]"
              />
              <span>Show my songs &amp; filter my feed to match this favorite genre</span>
            </label>
            {canPersistToDb && (
              <label className="flex items-center gap-2.5 text-xs text-[#5C534A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="accent-[#B84A2E]"
                />
                <span>Public collaborative crate (community members can add tracks)</span>
              </label>
            )}
          </div>

          {error && (
            <p className="rounded-md border border-[#B84A2E]/30 bg-[#B84A2E]/10 px-3 py-2 text-xs text-[#9E3D24]">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-[#DDD5C7] text-xs font-medium text-[#5C534A] hover:text-[#1F1B18] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingCover || resolvingUrl}
              className="inline-flex items-center gap-2 rounded-md bg-[#B84A2E] px-4 py-2 text-xs font-semibold text-[#FCF9F4] hover:bg-[#9E3D24] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>{submitting ? 'Saving Playlist...' : 'Save Playlist & Filter Feed'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
