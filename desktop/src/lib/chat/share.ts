export function useCanShare(): boolean {
  return false;
}
export async function shareEmbed(_embed: unknown, _conversationId?: string): Promise<void> {}
export async function shareToChat(_embed: unknown): Promise<void> {}
export async function shareTrack(_track: unknown): Promise<void> {}
