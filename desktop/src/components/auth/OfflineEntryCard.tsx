import {useTranslation} from 'react-i18next';
import {ChevronRight, Download, Globe} from '../../lib/icons';

/** Secondary entry — browse the offline (cached) library without signing in. */
export function OfflineEntryCard({onClick}: { onClick: () => void }) {
    const {t} = useTranslation();
    return (
        <button
            type="button"
            onClick={onClick}
            className="group relative flex w-full items-center gap-3 rounded-2xl bg-[var(--surface-panel)] px-4 py-3.5 text-left transition-colors duration-150 hover:bg-[var(--surface-ctrl)] active:scale-[0.985] cursor-pointer"
        >
        <span className="relative flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-ctrl)] group-hover:bg-[var(--surface-ctrl-hi)] transition-colors">
          <Globe size={18} className="text-sky-400" strokeWidth={1.7}/>
          <span className="absolute -bottom-1 -right-1 flex size-[18px] items-center justify-center rounded-full bg-emerald-400/90">
            <Download size={10} strokeWidth={3} className="text-emerald-950"/>
          </span>
        </span>

        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold tracking-tight text-ink-92">
            {t('auth.continueOffline')}
          </span>
          <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-45">
            {t('auth.continueOfflineDesc')}
          </span>
        </span>

        <ChevronRight
            size={16}
            className="shrink-0 text-ink-30 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-ink-70"
        />
        </button>
    );
}
