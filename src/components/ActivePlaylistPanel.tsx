import { useState } from 'react';
import {
  Disc3,
  Filter,
  ListPlus,
  Music2,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  formatDuration,
  usePlayerStore,
  type QueueTrack,
} from '../store/playerStore';
import type { UserPlaylist, UserPlaylistSong } from '../store/playlistStore';
import {
  FAVORITE_GENRE_OPTIONS,
  getGenreDisplayLabel,
  getRelatedTagsForGenre,
} from '../utils/genreMatch';

interface ActivePlaylistPanelProps {
  playlists: UserPlaylist[];
  activePlaylist: UserPlaylist | null;
  genreFilterActive: boolean;
  filteredFeedCount: number;
  onSelectPlaylist: (playlistId: string) => void;
  onOpenAddPlaylist: () => void;
  onToggleGenreFilter: () => void;
  onChangeFavoriteGenre: (playlistId: string, genre: string) => void;
  onAddSong: (playlistId: string, song: Omit<UserPlaylistSong, 'id'>) => void;
  onRemoveSong: (playlistId: string, songId: string) => void;
}

const TONES = ['#2E2622', '#394037', '#523B2B', '#23282D'];

function songToQueueTrack(song: UserPlaylistSong, playlistTitle: string): QueueTrack | null {
  if (!song.mediaUrl) return null;
  const hash = song.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return {
    id: song.id,
    mediaUrl: song.mediaUrl,
    provider: song.provider,
    title: song.title,
    artistName: song.artistName,
    curatorHandle: 'You',
    thumbnailUrl: song.thumbnailUrl ?? null,
    durationSeconds: song.durationSeconds || 215,
    tags: song.tags,
    crateName: playlistTitle,
    coverTone: TONES[hash % TONES.length],
    coverAccent: '#B84A2E',
  };
}

export function ActivePlaylistPanel({
  playlists,
  activePlaylist,
  genreFilterActive,
  filteredFeedCount,
  onSelectPlaylist,
  onOpenAddPlaylist,
  onToggleGenreFilter,
  onChangeFavoriteGenre,
  onAddSong,
  onRemoveSong,
}: ActivePlaylistPanelProps) {
  const [showAddRow, setShowAddRow] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newArtist, setNewArtist] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [coverFailed, setCoverFailed] = useState(false);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const queue = usePlayerStore((s) => s.queue);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const enqueueTrack = usePlayerStore((s) => s.enqueueTrack);

  if (!activePlaylist) {
    return (
      <div className="rounded-xl border border-[#DDD5C7] bg-[#FCF9F4] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5 min-w-0">
          <p className="font-display text-base font-semibold text-[#1F1B18]">
            Tune your feed to your playlist
          </p>
          <p className="text-xs text-[#5C534A]">
            Add a playlist to display your songs here and automatically filter your Discovery Feed by your favorite genre.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddPlaylist}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#B84A2E] text-xs font-semibold text-[#FCF9F4] hover:bg-[#9E3D24] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Playlist</span>
        </button>
      </div>
    );
  }

  const genreLabel = getGenreDisplayLabel(activePlaylist.favoriteGenre);
  const playableTracks = activePlaylist.songs
    .map((s) => songToQueueTrack(s, activePlaylist.title))
    .filter((t): t is QueueTrack => Boolean(t));

  const handleQueueAll = () => {
    playableTracks.forEach((trk, idx) => {
      if (idx === 0 && !currentTrack) {
        playTrack(trk);
      } else {
        enqueueTrack(trk);
      }
    });
  };

  const handleAddInlineSong = () => {
    if (!newTitle.trim()) return;
    const cleanUrl = newUrl.trim();
    const provider = cleanUrl.includes('youtu') ? 'youtube' : 'soundcloud';
    onAddSong(activePlaylist.id, {
      title: newTitle.trim(),
      artistName: newArtist.trim() || 'Independent Artist',
      mediaUrl: cleanUrl || null,
      provider,
      genre: activePlaylist.favoriteGenre,
      tags: getRelatedTagsForGenre(activePlaylist.favoriteGenre).slice(0, 3),
      thumbnailUrl: null,
      durationSeconds: 220,
    });
    setNewTitle('');
    setNewArtist('');
    setNewUrl('');
    setShowAddRow(false);
  };

  return (
    <section
      aria-label="Your Playlist and Favorite Genre Filter"
      className="rounded-xl border border-[#DDD5C7] bg-[#FCF9F4] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DDD5C7] pb-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-14 h-14 shrink-0 rounded-lg border border-[#DDD5C7] bg-[#EFE9DE] overflow-hidden flex items-center justify-center text-[#5C534A]">
            {activePlaylist.coverUrl && !coverFailed ? (
              <img
                src={activePlaylist.coverUrl}
                alt={`${activePlaylist.title} cover`}
                referrerPolicy="no-referrer"
                onError={() => setCoverFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Disc3 className="w-6 h-6 text-[#B84A2E]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5C534A]">
              <span className="font-semibold text-[#B84A2E]">Your Playlist</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {activePlaylist.songs.length} song{activePlaylist.songs.length === 1 ? '' : 's'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Favorite Genre: {genreLabel}</span>
            </div>
            <h3 className="mt-0.5 font-display text-xl font-semibold text-[#1F1B18] truncate">
              {activePlaylist.title}
            </h3>
            {activePlaylist.description && (
              <p className="text-xs text-[#5C534A] truncate">
                {activePlaylist.description}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {playlists.length > 1 && (
            <select
              aria-label="Switch active playlist"
              value={activePlaylist.id}
              onChange={(e) => onSelectPlaylist(e.target.value)}
              className="rounded-md border border-[#DDD5C7] bg-[#F7F3EC] px-2.5 py-1.5 text-xs text-[#1F1B18] focus:outline-none focus:border-[#B84A2E]"
            >
              {playlists.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.title} ({pl.songs.length})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={onToggleGenreFilter}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              genreFilterActive
                ? 'bg-[#B84A2E] text-[#FCF9F4] hover:bg-[#9E3D24]'
                : 'border border-[#DDD5C7] bg-[#F7F3EC] text-[#1F1B18] hover:border-[#B84A2E]'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>
              {genreFilterActive
                ? `Feed Filtered: ${genreLabel} (${filteredFeedCount})`
                : `Filter Feed: ${genreLabel}`}
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenAddPlaylist}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#DDD5C7] bg-[#F7F3EC] text-xs font-medium text-[#1F1B18] hover:border-[#B84A2E] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Playlist</span>
          </button>
        </div>
      </div>

      {/* Playlist Songs List */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#5C534A]">
            Songs in {activePlaylist.title}
          </span>
          <div className="flex items-center gap-3">
            {playableTracks.length > 0 && (
              <button
                type="button"
                onClick={handleQueueAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1F1B18] hover:text-[#B84A2E] cursor-pointer"
              >
                <ListPlus className="w-3.5 h-3.5" />
                <span>Queue playable ({playableTracks.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddRow((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#B84A2E] hover:text-[#9E3D24] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddRow ? 'Close' : 'Add Song'}</span>
            </button>
          </div>
        </div>

        {showAddRow && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 rounded-md border border-[#DDD5C7] bg-[#F7F3EC] p-2.5">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Song title"
              className="sm:col-span-4 rounded border border-[#DDD5C7] bg-[#FCF9F4] px-2.5 py-1.5 text-xs text-[#1F1B18]"
            />
            <input
              type="text"
              value={newArtist}
              onChange={(e) => setNewArtist(e.target.value)}
              placeholder="Artist"
              className="sm:col-span-3 rounded border border-[#DDD5C7] bg-[#FCF9F4] px-2.5 py-1.5 text-xs text-[#1F1B18]"
            />
            <input
              type="url"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="SoundCloud/YouTube URL (optional)"
              className="sm:col-span-3 rounded border border-[#DDD5C7] bg-[#FCF9F4] px-2.5 py-1.5 text-xs text-[#1F1B18]"
            />
            <button
              type="button"
              onClick={handleAddInlineSong}
              className="sm:col-span-2 rounded bg-[#1F1B18] px-2.5 py-1.5 text-xs font-semibold text-[#FCF9F4] hover:bg-[#B84A2E] cursor-pointer"
            >
              Add Song
            </button>
          </div>
        )}

        {activePlaylist.songs.length === 0 ? (
          <p className="rounded-md border border-dashed border-[#DDD5C7] bg-[#F7F3EC] px-4 py-4 text-xs text-[#5C534A] text-center">
            No songs added to this playlist yet. Click Add Song above to list your tracks.
          </p>
        ) : (
          <ul className="divide-y divide-[#DDD5C7] rounded-lg border border-[#DDD5C7] bg-[#F7F3EC] px-3.5 max-h-60 overflow-y-auto">
            {activePlaylist.songs.map((song, idx) => {
              const qTrack = songToQueueTrack(song, activePlaylist.title);
              const isCurrent = Boolean(qTrack && currentTrack?.id === qTrack.id);
              const isQueued = Boolean(qTrack && queue.some((q) => q.id === qTrack.id));

              return (
                <li
                  key={song.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono-tabular text-[11px] text-[#5C534A] w-5 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <Music2 className="w-3.5 h-3.5 text-[#B84A2E] shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium text-[#1F1B18] truncate">
                        {song.title}
                      </p>
                      <p className="text-[11px] text-[#5C534A] truncate">
                        {song.artistName}
                        {song.genre ? ` · ${song.genre}` : ''}
                        {song.durationSeconds ? ` · ${formatDuration(song.durationSeconds)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {qTrack && (
                      <>
                        <button
                          type="button"
                          onClick={() => (isCurrent ? togglePlay() : playTrack(qTrack))}
                          aria-label={isCurrent && isPlaying ? `Pause ${song.title}` : `Play ${song.title}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#B84A2E] text-[11px] font-semibold text-[#FCF9F4] hover:bg-[#9E3D24] cursor-pointer"
                        >
                          {isCurrent && isPlaying ? (
                            <Pause className="w-3 h-3" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                          <span>{isCurrent && isPlaying ? 'Pause' : 'Play'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isCurrent || isQueued}
                          onClick={() => enqueueTrack(qTrack)}
                          className="px-2 py-1 rounded border border-[#DDD5C7] bg-[#FCF9F4] text-[11px] font-medium text-[#1F1B18] hover:border-[#B84A2E] disabled:opacity-50 cursor-pointer"
                        >
                          {isCurrent ? 'Playing' : isQueued ? 'Queued' : 'Queue'}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveSong(activePlaylist.id, song.id)}
                      aria-label={`Remove ${song.title} from playlist`}
                      className="p-1 text-[#5C534A] hover:text-[#B84A2E] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Quick Favorite Genre Switcher */}
      <div className="border-t border-[#DDD5C7] pt-3 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-[#5C534A] mr-1">
          Favorite genre filter:
        </span>
        {FAVORITE_GENRE_OPTIONS.slice(0, 6).map((g) => {
          const active = activePlaylist.favoriteGenre === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => onChangeFavoriteGenre(activePlaylist.id, g.id)}
              className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#1F1B18] text-[#FCF9F4]'
                  : 'bg-[#F7F3EC] border border-[#DDD5C7] text-[#5C534A] hover:text-[#1F1B18]'
              }`}
            >
              {g.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
