export const BURST_LIMIT = 20;
export const BURST_WINDOW_MS = 2_000;

export interface EpisodeInfo {
  method: string;
  path: string;
  status: string;
  session?: string;
}

export interface Episode extends EpisodeInfo {
  first: number;
  last: number;
  omitted: number;
}

interface State extends Episode {
  recent: number[];
}

/**
 * Freno por clave: con más de BURST_LIMIT repeticiones en la ventana se omite
 * hasta que la clave pase una ventana entera en calma.
 */
export function createBurstGuard(events: {
  onStart: (info: EpisodeInfo) => void;
  onEnd: (episode: Episode) => void;
}) {
  const states = new Map<string, State>();

  function end(key: string, { recent, ...episode }: State): void {
    states.delete(key);
    if (episode.omitted) events.onEnd(episode);
  }

  const sweep = (now: number) => {
    for (const [key, state] of states) {
      if (now - state.last >= BURST_WINDOW_MS) end(key, state);
    }
  };

  return {
    omit(key: string, info: EpisodeInfo, now: number): boolean {
      let state = states.get(key);
      if (state && now - state.last >= BURST_WINDOW_MS) {
        end(key, state);
        state = undefined;
      }
      if (!state) states.set(key, (state = { ...info, first: now, last: now, omitted: 0, recent: [] }));
      state.last = now;
      if (!state.omitted) {
        state.recent = state.recent.filter((at) => now - at < BURST_WINDOW_MS);
        state.recent.push(now);
        if (state.recent.length <= BURST_LIMIT) return false;
        state.recent = [];
        events.onStart(info);
      }
      state.omitted++;
      return true;
    },
    sweep,
    flush: () => sweep(Infinity),
  };
}
