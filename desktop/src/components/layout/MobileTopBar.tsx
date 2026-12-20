import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppIconUrl } from '../../lib/app-icon';
import { ChevronLeft, Search, WifiOff, X } from '../../lib/icons';
import { useAppMode } from '../../stores/app-status';
import { useAuthStore } from '../../stores/auth';
import { useSearchHistoryStore } from '../../stores/searchHistory';
import { useSearchQueryStore } from '../../stores/searchQuery';
import { useSettingsStore } from '../../stores/settings';
import { Avatar } from '../ui/Avatar';

const ROOT_ROUTES = new Set(['/home', '/search', '/moments', '/library', '/settings']);

function routeTitleKey(pathname: string): string {
  if (/^\/home\/?$/.test(pathname)) return 'mobile.home';
  if (/^\/search\/?$/.test(pathname)) return 'mobile.search';
  if (/^\/moments\/?$/.test(pathname)) return 'mobile.moments';
  if (/^\/library\/?$/.test(pathname)) return 'mobile.library';
  if (/^\/settings\/?$/.test(pathname)) return 'mobile.settings';
  if (/^\/discover\/?$/.test(pathname)) return 'nav.discover';
  if (/^\/offline\/?$/.test(pathname)) return 'nav.offline';
  if (/^\/library\/likes/.test(pathname)) return 'library.likedTracks';
  if (/^\/library\/playlists/.test(pathname)) return 'search.playlists';
  if (/^\/library\/following/.test(pathname)) return 'nav.following';
  if (/^\/library\/history/.test(pathname)) return 'library.history';
  if (/^\/library\/stats/.test(pathname)) return 'stats.title';
  if (/^\/library\/dislikes/.test(pathname)) return 'dislikes.title';
  if (/^\/library\/superlikes/.test(pathname)) return 'superlikes.title';
  if (/^\/track\//.test(pathname)) return 'mobile.route.track';
  if (/^\/playlist\//.test(pathname)) return 'mobile.route.playlist';
  if (/^\/user\//.test(pathname)) return 'mobile.route.user';
  if (/^\/artist\//.test(pathname)) return 'mobile.route.artist';
  if (/^\/album\//.test(pathname)) return 'mobile.route.album';
  return 'mobile.home';
}

export const MobileTopBar = React.memo(function MobileTopBar() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const pathname = location.pathname;
  const appIcon = useSettingsStore((s) => s.appIcon);
  const iconSrc = useAppIconUrl(appIcon);
  const user = useAuthStore((s) => s.user);
  const appMode = useAppMode();
  const q = useSearchQueryStore((s) => s.q);
  const setQ = useSearchQueryStore((s) => s.setQ);
  const addQuery = useSearchHistoryStore((s) => s.addQuery);

  const onSearchPage = /^\/search\/?$/.test(pathname);
  const isRootTab = ROOT_ROUTES.has(pathname.replace(/\/$/, '') || '/home');
  const canGoBack = !isRootTab && location.key !== 'default';
  const titleKey = useMemo(() => routeTitleKey(pathname), [pathname]);

  return (
    <header
      data-ui="mobile-topbar"
      className="relative z-30 flex w-full shrink-0 items-center gap-2 bg-transparent px-2.5 select-none"
      style={{
        minHeight: 'calc(48px + env(safe-area-inset-top, 0px))',
        paddingTop: 'env(safe-area-inset-top, 0px)',
      }}
    >
      <div className="flex shrink-0 items-center">
        {canGoBack ? (
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label={t('common.back')}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-ink-75 transition-colors hover:bg-[var(--surface-ctrl)] hover:text-ink"
          >
            <ChevronLeft size={20} strokeWidth={2.2} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => navigate('/home')}
            aria-label={t('mobile.home')}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-2 rounded-full px-1.5 text-ink transition-colors hover:bg-[var(--surface-ctrl)]"
          >
            <img src={iconSrc} alt="SoundCloud" draggable={false} className="h-7 w-7 shrink-0" />
          </button>
        )}
      </div>

      <div className="flex min-w-0 flex-1 items-center">
        {onSearchPage ? (
          <div className="flex h-11 w-full min-w-0 items-center gap-2 rounded-full bg-[var(--surface-ctrl)] pl-3 pr-1.5">
            <Search size={16} className="shrink-0 text-ink-50" />
            <input
              id="global-search-input"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && q.trim().length >= 2) {
                  addQuery(q.trim());
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  e.currentTarget.blur();
                }
              }}
              placeholder={t('mobile.searchPlaceholder')}
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-35 select-text"
            />
            {q ? (
              <button
                type="button"
                onClick={() => setQ('')}
                aria-label={t('search.clear')}
                className="flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-50 hover:text-ink"
              >
                <X size={15} />
              </button>
            ) : null}
          </div>
        ) : (
          <span className="truncate px-1 text-[16px] font-bold tracking-[-0.02em] text-ink">
            {t(titleKey)}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {appMode !== 'online' && (
          <button
            type="button"
            onClick={() => navigate('/offline')}
            aria-label={t('nav.offline')}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-[var(--color-accent)] transition-colors hover:bg-[var(--surface-ctrl)]"
          >
            <WifiOff size={18} />
          </button>
        )}
        {!onSearchPage && (
          <button
            type="button"
            onClick={() => navigate('/search')}
            aria-label={t('mobile.search')}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-ink-70 transition-colors hover:bg-[var(--surface-ctrl)] hover:text-ink"
          >
            <Search size={18} />
          </button>
        )}
        {user && (
          <button
            type="button"
            onClick={() => navigate(`/user/${encodeURIComponent(user.urn)}`)}
            aria-label={t('mobile.profile')}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-[var(--surface-ctrl)]"
          >
            <Avatar src={user.avatar_url} alt={user.username} size={28} />
          </button>
        )}
      </div>
    </header>
  );
});
