import { useCallback, useSyncExternalStore } from 'react';
import type { MediaProvider } from './playerStore';

export interface UserPlaylistSong {
  id: string;
  title: string;
  artistName: string;
  mediaUrl: string | null;
  provider: MediaProvider;
  genre?: string | null;
  tags: string[];
  thumbnailUrl?: string | null;
  durationSeconds: number;
}

export interface UserPlaylist {
  id: string;
  crateId?: string | null;
  title: string;
  description?: string | null;
  coverUrl?: string | null;
  favoriteGenre: string;
  sourceUrl?: string | null;
  songs: UserPlaylistSong[];
  createdAt: string;
}

interface PlaylistStoreState {
  playlists: UserPlaylist[];
  activePlaylistId: string | null;
  genreFilterActive: boolean;
  addPlaylist: (
    playlist: Omit<UserPlaylist, 'id' | 'createdAt'> & { id?: string },
    activateFilter?: boolean,
  ) => UserPlaylist;
  addSongToPlaylist: (playlistId: string, song: Omit<UserPlaylistSong, 'id'>) => void;
  removeSongFromPlaylist: (playlistId: string, songId: string) => void;
  setActivePlaylist: (playlistId: string | null) => void;
  setPlaylistFavoriteGenre: (playlistId: string, genre: string) => void;
  setGenreFilterActive: (active: boolean) => void;
  removePlaylist: (playlistId: string) => void;
}

const STORAGE_KEY = 'sona-user-playlists-v1';
const listeners = new Set<() => void>();

interface PersistedPlaylistData {
  playlists: UserPlaylist[];
  activePlaylistId: string | null;
  genreFilterActive: boolean;
}

function readPersistedPlaylists(): PersistedPlaylistData {
  if (typeof window === 'undefined') {
    return { playlists: [], activePlaylistId: null, genreFilterActive: false };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { playlists: [], activePlaylistId: null, genreFilterActive: false };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedPlaylistData>;
    return {
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
      activePlaylistId:
        typeof parsed.activePlaylistId === 'string' ? parsed.activePlaylistId : null,
      genreFilterActive: Boolean(parsed.genreFilterActive),
    };
  } catch {
    return { playlists: [], activePlaylistId: null, genreFilterActive: false };
  }
}

function writePersistedPlaylists(current: PlaylistStoreState): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PersistedPlaylistData = {
      playlists: current.playlists,
      activePlaylistId: current.activePlaylistId,
      genreFilterActive: current.genreFilterActive,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Keep runtime functional if localStorage is unavailable
  }
}

const initial = readPersistedPlaylists();

let state: PlaylistStoreState = {
  playlists: initial.playlists,
  activePlaylistId: initial.activePlaylistId,
  genreFilterActive: initial.genreFilterActive,

  addPlaylist: (input, activateFilter = true) => {
    const id =
      input.id ??
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `pl-${Date.now()}`);
    const created: UserPlaylist = {
      ...input,
      id,
      createdAt: new Date().toISOString(),
    };
    updateState({
      playlists: [created, ...state.playlists.filter((p) => p.id !== id)],
      activePlaylistId: id,
      genreFilterActive: activateFilter,
    });
    return created;
  },

  addSongToPlaylist: (playlistId, songInput) => {
    const song: UserPlaylistSong = {
      ...songInput,
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `song-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    updateState({
      playlists: state.playlists.map((pl) =>
        pl.id === playlistId ? { ...pl, songs: [...pl.songs, song] } : pl,
      ),
    });
  },

  removeSongFromPlaylist: (playlistId, songId) => {
    updateState({
      playlists: state.playlists.map((pl) =>
        pl.id === playlistId
          ? { ...pl, songs: pl.songs.filter((s) => s.id !== songId) }
          : pl,
      ),
    });
  },

  setActivePlaylist: (playlistId) => {
    updateState({
      activePlaylistId: playlistId,
      genreFilterActive: playlistId ? true : false,
    });
  },

  setPlaylistFavoriteGenre: (playlistId, genre) => {
    updateState({
      playlists: state.playlists.map((pl) =>
        pl.id === playlistId ? { ...pl, favoriteGenre: genre } : pl,
      ),
      genreFilterActive: true,
    });
  },

  setGenreFilterActive: (active) => {
    updateState({ genreFilterActive: active });
  },

  removePlaylist: (playlistId) => {
    const remaining = state.playlists.filter((p) => p.id !== playlistId);
    const nextActive =
      state.activePlaylistId === playlistId
        ? remaining[0]?.id ?? null
        : state.activePlaylistId;
    updateState({
      playlists: remaining,
      activePlaylistId: nextActive,
      genreFilterActive: Boolean(nextActive) && state.genreFilterActive,
    });
  },
};

function updateState(patch: Partial<PlaylistStoreState>): void {
  state = { ...state, ...patch };
  writePersistedPlaylists(state);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePlaylistStore<T>(selector: (current: PlaylistStoreState) => T): T {
  const getSnapshot = useCallback(() => selector(state), [selector]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
