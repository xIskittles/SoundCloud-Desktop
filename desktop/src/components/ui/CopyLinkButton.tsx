import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, LinkIcon as Link } from '../../lib/icons';
import { cleanPermalink } from '../../lib/permalink';

export function CopyLinkButton({
  url,
  size = 'md',
}: {
  url: string | undefined;
  size?: 'sm' | 'md';
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    if (!url) return;
    navigator.clipboard.writeText(cleanPermalink(url));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [url]);

  if (!url) return null;

  const iconSize = size === 'sm' ? 13 : 15;

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center gap-1.5 font-medium transition-colors duration-200 ease-[var(--ease-apple)] cursor-pointer rounded-full ${
        copied
          ? 'bg-emerald-500/15 text-emerald-400'
          : 'bg-[var(--surface-ctrl)] hover:bg-[var(--surface-ctrl-hi)] text-ink-55 hover:text-ink-85'
      } ${size === 'sm' ? 'px-3 py-1.5 text-[11px]' : 'h-11 px-5 text-[12px]'}`}
    >
      {copied ? <Check size={iconSize} className="text-emerald-400" /> : <Link size={iconSize} />}
      {copied ? t('auth.copied') : t('auth.copyLink')}
    </button>
  );
}
