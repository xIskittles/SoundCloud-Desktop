import React from 'react';
import { useTranslation } from 'react-i18next';
import type { RemoteVerdict } from '../../lib/host-status';

const TONE: Record<RemoteVerdict, { dot: string; text: string }> = {
  up: { dot: 'bg-emerald-400', text: 'text-emerald-300/90' },
  down: { dot: 'bg-red-400', text: 'text-red-300/90' },
  unknown: { dot: 'bg-ink/30', text: 'text-ink-45' },
};

export const RemoteCheck = React.memo(({ verdict }: { verdict: RemoteVerdict }) => {
  const { t } = useTranslation();
  const tone = TONE[verdict];
  return (
    <div className="inline-flex items-center gap-2 mt-4 px-3 py-1.5 rounded-full bg-[var(--surface-ctrl)]">
      <span className="relative flex w-2 h-2 shrink-0">
        {verdict !== 'unknown' && (
          <span className={`absolute inset-0 rounded-full ${tone.dot} opacity-60 animate-ping`} />
        )}
        <span className={`relative w-2 h-2 rounded-full ${tone.dot}`} />
      </span>
      <span className={`text-[11px] font-medium ${tone.text}`}>
        {t(`hostStatus.remote.${verdict}`)}
      </span>
    </div>
  );
});
