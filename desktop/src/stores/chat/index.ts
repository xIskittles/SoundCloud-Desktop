import { create } from 'zustand';
import type { ChatPhase } from '../../lib/chat/types';

interface ChatState {
  status: { phase: ChatPhase | null };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  config: { media?: any; maxUploadBytes?: number } | null;
  unreadTotal: number;
  activeConversationId: string | null;
  setStatus: (status: { phase: ChatPhase | null }) => void;
  hydrate: () => Promise<void>;
  reset: () => void;
}

export const useChatStore = create<ChatState>(() => ({
  status: { phase: null },
  config: null,
  unreadTotal: 0,
  activeConversationId: null,
  setStatus: () => {},
  hydrate: async () => {},
  reset: () => {},
}));

export function selectChatReady(_state: ChatState): boolean {
  return false;
}

export function selectChatEnabled(_state: ChatState): boolean {
  return false;
}
