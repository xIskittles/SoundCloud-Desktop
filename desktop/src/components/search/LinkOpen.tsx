import { AlertCircle, ArrowLeft, Link2, Loader2, RefreshCw } from 'lucide-react';
import { memo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../lib/api-client';
import { useResolvedLink } from '../../lib/search';
import { linkRoute, type SoundCloudLink } from '../../lib/soundcloudLink';
import { useSearchQueryStore } from '../../stores/searchQuery';

type Failure = 'notFound' | 'unsupported' | 'unreachable';

function failureOf(error: unknown): Failure {
  if (!(error instanceof ApiError) || error.status >= 500 || error.status === 429) {
    return 'unreachable';
  }
  return error.status === 400 ? 'unsupported' : 'notFound';
}

export const LinkOpen = memo(function LinkOpen({ link }: { link: SoundCloudLink }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const setQ = useSearchQueryStore((s) => s.setQ);
  const url = link.kind === 'url' ? link.url : null;
  const resolved = useResolvedLink(url);
  const target =
    link.kind === 'urn' ? linkRoute(link.urn) : resolved.data ? linkRoute(resolved.data.urn) : null;

  useEffect(() => {
    if (!target) return;
    navigate(target);
    setQ('');
  }, [target, navigate, setQ]);

  const failure: Failure | null = resolved.isError
    ? failureOf(resolved.error)
    : resolved.data && !target
      ? 'unsupported'
      : null;

  return (
    <div className="flex justify-center px-4 pt-16">
      <div className="w-full max-w-[440px] flex flex-col items-center gap-4 p-8 rounded-2xl bg-[var(--surface-panel)] text-center">
        <div className="w-14 h-14 flex items-center justify-center rounded-2xl bg-[var(--surface-ctrl)]">
          {failure ? (
            <AlertCircle size={24} className="text-ink-50" />
          ) : (
            <Loader2 size={24} className="text-accent animate-spin" />
          )}
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-[15px] font-semibold text-ink-90">
            {failure ? t(`search.link.${failure}Title`) : t('search.link.opening')}
          </p>
          {failure === 'notFound' && (
            <p className="text-[12px] text-ink-45">{t('search.link.notFoundBody')}</p>
          )}
          {failure === 'unreachable' && (
            <p className="text-[12px] text-ink-45">{t('search.link.unreachableBody')}</p>
          )}
          <p className="flex items-center justify-center gap-1.5 text-[12px] text-ink-40 font-mono">
            <Link2 size={12} />
            <span className="max-w-[300px] truncate">
              {url ?? (link.kind === 'urn' ? link.urn : '')}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setQ('')}
            className="inline-flex items-center gap-1.5 h-9 px-5 rounded-full bg-[var(--surface-ctrl)] text-[13px] text-ink-80 cursor-pointer transition-colors hover:bg-[var(--surface-ctrl-hi)]"
          >
            <ArrowLeft size={14} />
            {t('search.back')}
          </button>
          {failure === 'unreachable' && (
            <button
              type="button"
              onClick={() => void resolved.refetch()}
              className="inline-flex items-center gap-1.5 h-9 px-5 rounded-full bg-[var(--surface-ctrl)] text-[13px] text-ink-80 cursor-pointer transition-colors hover:bg-[var(--surface-ctrl-hi)]"
            >
              <RefreshCw size={14} />
              {t('search.error.retry')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
