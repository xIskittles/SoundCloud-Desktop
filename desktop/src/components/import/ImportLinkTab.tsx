import { useTranslation } from 'react-i18next';

const SOURCES = ['spotify', 'youtube', 'yandex'] as const;

interface Props {
  url: string;
  onUrl: (url: string) => void;
  detected: string | null;
  disabled: boolean;
}

export function ImportLinkTab({ url, onUrl, detected, disabled }: Props) {
  const { t } = useTranslation();
  const unknown = url.trim() !== '' && detected === null;

  return (
    <div className="space-y-4">
      <input
        type="text"
        value={url}
        onChange={(e) => onUrl(e.target.value)}
        placeholder={t('importer.linkPlaceholder')}
        disabled={disabled}
        className="w-full px-4 py-3 rounded-xl bg-[var(--surface-ctrl)] text-[13px] text-ink-85 placeholder:text-ink-30 focus:bg-[var(--surface-ctrl-hi)] transition-colors duration-150 outline-none disabled:opacity-50"
      />
      <div className="flex flex-wrap gap-2">
        {SOURCES.map((source) => (
          <span
            key={source}
            className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
              detected === source
                ? 'bg-accent/15 text-accent'
                : unknown
                  ? 'bg-red-500/12 text-ink-45'
                  : 'bg-[var(--surface-ctrl)] text-ink-45'
            }`}
          >
            {t(`importer.source.${source}`)}
          </span>
        ))}
      </div>
      {unknown && <p className="text-[12px] text-red-300/90">{t('importer.unknownLink')}</p>}
    </div>
  );
}
