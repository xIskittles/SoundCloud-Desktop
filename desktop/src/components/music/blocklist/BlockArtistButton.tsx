import { useTranslation } from 'react-i18next';
import { Ban, Loader2 } from '../../../lib/icons';
import type { BlockTarget } from './targets';
import { useBlockToggle } from './useBlockToggle';

export function BlockArtistButton({ target }: { target: BlockTarget | null }) {
  const { t } = useTranslation();
  const { blocked, busy, toggle } = useBlockToggle(target);
  if (!target) return null;

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={blocked}
      title={blocked ? t('blocklist.unblock') : t('blocklist.playerHint')}
      className={`group inline-flex items-center gap-1.5 h-11 px-5 rounded-full text-[12px] font-medium transition-colors duration-150 cursor-pointer disabled:opacity-60 ${
        blocked
          ? 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
          : 'bg-[var(--surface-ctrl)] hover:bg-[var(--surface-ctrl-hi)] text-ink-65 hover:text-rose-300'
      }`}
    >
      {busy ? <Loader2 size={15} className="animate-spin" /> : <Ban size={15} />}
      {blocked ? (
        <>
          <span className="group-hover:hidden">{t('blocklist.blocked')}</span>
          <span className="hidden group-hover:inline">{t('blocklist.unblock')}</span>
        </>
      ) : (
        t('blocklist.block')
      )}
    </button>
  );
}
