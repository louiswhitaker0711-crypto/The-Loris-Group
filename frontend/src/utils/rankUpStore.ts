import { create } from 'zustand';

export type RankUpContent = {
  emoji?: string;
  title: string;
  subtitle?: string;
  /** 'levelup' = the full Sales Path takeover (aurora + confetti + 3D medal). */
  /** 'liquid' = the celebration badge fills up like liquid (new animations trial). */
  variant?: 'default' | 'levelup' | 'liquid';
};

type RankUpState = {
  content: RankUpContent | null;
  /** Moments waiting their turn (several can land at once: goal hit + new best day). */
  queue: RankUpContent[];
  fire: (opts: RankUpContent) => void;
  clear: () => void;
};

/**
 * Global trigger for the RankUp "big moment" overlay — mirrors alertStore.ts
 * so any screen (or a background badge-watcher) can fire a celebration
 * without needing a ref to a specific mounted component.
 */
export const useRankUpStore = create<RankUpState>((set) => ({
  content: null,
  queue: [],
  fire: (opts) => set((st) => {
    const next = { emoji: opts.emoji ?? '🏆', title: opts.title, subtitle: opts.subtitle, variant: opts.variant ?? 'default' };
    return st.content ? { queue: [...st.queue, next] } : { content: next };
  }),
  clear: () => {
    set({ content: null });
    // The next moment, after a breath.
    setTimeout(() => set((st) => (st.content || !st.queue.length ? st : { content: st.queue[0], queue: st.queue.slice(1) })), 450);
  },
}));
