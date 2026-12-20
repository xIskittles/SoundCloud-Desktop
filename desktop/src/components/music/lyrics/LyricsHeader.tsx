import React from 'react';
import { useTranslation } from 'react-i18next';
import { PanelLeftClose, PanelLeftOpen, X } from '../../../lib/icons';
import { useIsMobileLayout } from '../../../lib/mobile-layout';
import type { LyricsPanelTab } from '../../../stores/lyrics';
import type { Track } from '../../../stores/player';
import { VideoToggle } from './VideoToggle';

const TabButton = React.memo(
  ({
    active,
    mobile,
    children,
    onClick,
  }: {
    active: boolean;
    mobile?: boolean;
    children: React.ReactNode;
    onClick: () => void;
  }) => (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full text-[12px] font-semibold transition-colors duration-150 cursor-pointer outline-none ${
        mobile ? 'min-h-[44px] min-w-[44px] px-3 truncate' : 'px-3.5 py-1.5'
      } ${active ? 'bg-[#252529] text-ink' : 'text-ink-55 hover:text-ink hover:bg-ink/[0.07]'}`}
    >
      {children}
    </button>
  ),
);

const glassBtnDesktop =
  'w-8 h-8 rounded-full flex items-center justify-center text-ink-55 hover:text-ink hover:bg-[#252529] transition-colors duration-150 cursor-pointer outline-none';
const glassBtnMobile =
  'min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center text-ink-55 hover:text-ink hover:bg-[#252529] transition-colors duration-150 cursor-pointer outline-none';

interface LyricsHeaderProps {
  track: Track;
  tab: LyricsPanelTab;
  rightPanelOpen: boolean;
  onSelectTab: (tab: LyricsPanelTab) => void;
  onTogglePanel: () => void;
  onClose: () => void;
}

/** Floating top chrome. The close button is absolutely pinned top-right so it
 *  never shifts between split / focus modes (the old bug). Tabs float centred in
 *  their own glass pill; the panel toggle + close sit as a fixed right cluster. */
export const LyricsHeader = React.memo(
  ({ track, tab, rightPanelOpen, onSelectTab, onTogglePanel, onClose }: LyricsHeaderProps) => {
    const { t } = useTranslation();
    const isMobile = useIsMobileLayout();
    const glassBtn = isMobile ? glassBtnMobile : glassBtnDesktop;

    return (
      <div
        className={`absolute top-0 inset-x-0 z-20 flex items-center ${
          isMobile ? 'justify-between gap-2 px-3' : 'h-16 justify-end px-5'
        }`}
        style={
          isMobile
            ? {
                minHeight: 'calc(4rem + env(safe-area-inset-top, 0px))',
                paddingTop: 'env(safe-area-inset-top, 0px)',
              }
            : undefined
        }
        data-tauri-drag-region
      >
        {/* centred tabs on desktop, left flex item on mobile */}
        <div
          className={`inline-flex items-center gap-0.5 rounded-full bg-[#141416]/90 p-1 ${
            isMobile ? 'min-w-0 shrink' : 'absolute left-1/2 -translate-x-1/2'
          }`}
        >
          <TabButton
            active={rightPanelOpen && tab === 'lyrics'}
            mobile={isMobile}
            onClick={() => onSelectTab('lyrics')}
          >
            {t('track.lyrics')}
          </TabButton>
          <TabButton
            active={rightPanelOpen && tab === 'comments'}
            mobile={isMobile}
            onClick={() => onSelectTab('comments')}
          >
            {t('track.comments')}
          </TabButton>
        </div>

        {/* fixed right cluster — always top-right */}
        <div className="flex shrink-0 items-center gap-1 rounded-full bg-[#141416]/90 p-1">
          <VideoToggle track={track} className={glassBtn} />
          <button
            type="button"
            onClick={onTogglePanel}
            aria-label={rightPanelOpen ? t('track.hidePanel') : t('track.showPanel')}
            title={rightPanelOpen ? t('track.hidePanel') : t('track.showPanel')}
            className={glassBtn}
          >
            {rightPanelOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            title={t('common.close')}
            className={glassBtn}
          >
            <X size={16} />
          </button>
        </div>
      </div>
    );
  },
);
