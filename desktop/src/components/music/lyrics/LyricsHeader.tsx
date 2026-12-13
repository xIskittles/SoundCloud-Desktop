import React from 'react';
import {useTranslation} from 'react-i18next';
import {PanelLeftClose, PanelLeftOpen, X} from '../../../lib/icons';
import type {LyricsPanelTab} from '../../../stores/lyrics';
import type {Track} from '../../../stores/player';
import {VideoToggle} from './VideoToggle';

const TabButton = React.memo(
    ({
         active,
         children,
         onClick,
     }: {
        active: boolean;
        children: React.ReactNode;
        onClick: () => void;
    }) => (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold transition-colors duration-150 cursor-pointer outline-none ${
                active
                    ? 'bg-white/[0.13] text-white'
                    : 'text-white/50 hover:text-white/85 hover:bg-white/[0.06]'
            }`}
        >
            {children}
        </button>
    ),
);

const glassBtn =
    'w-8 h-8 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-white/[0.08] transition-colors duration-150 cursor-pointer outline-none';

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
    ({track, tab, rightPanelOpen, onSelectTab, onTogglePanel, onClose}: LyricsHeaderProps) => {
        const {t} = useTranslation();
        return (
            <div
                className="absolute top-0 inset-x-0 z-20 h-16 flex items-center justify-end px-5"
                data-tauri-drag-region
            >
                {/* centred tabs */}
                <div
                    className="absolute left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 rounded-full border border-white/[0.06] bg-[rgb(12_12_15/0.58)] p-1 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)]">
                    <TabButton
                        active={rightPanelOpen && tab === 'lyrics'}
                        onClick={() => onSelectTab('lyrics')}
                    >
                        {t('track.lyrics')}
                    </TabButton>
                    <TabButton
                        active={rightPanelOpen && tab === 'comments'}
                        onClick={() => onSelectTab('comments')}
                    >
                        {t('track.comments')}
                    </TabButton>
                </div>

                {/* fixed right cluster — always top-right */}
                <div className="flex items-center gap-1 rounded-full border border-white/[0.06] bg-[rgb(12_12_15/0.58)] p-1 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)]">
                    <VideoToggle track={track} className={glassBtn}/>
                    <button
                        type="button"
                        onClick={onTogglePanel}
                        aria-label={rightPanelOpen ? t('track.hidePanel') : t('track.showPanel')}
                        title={rightPanelOpen ? t('track.hidePanel') : t('track.showPanel')}
                        className={glassBtn}
                    >
                        {rightPanelOpen ? <PanelLeftClose size={16}/> : <PanelLeftOpen size={16}/>}
                    </button>
                    <button type="button" onClick={onClose} aria-label={t('common.close')} title={t('common.close')} className={glassBtn}>
                        <X size={16}/>
                    </button>
                </div>
            </div>
        );
    },
);
