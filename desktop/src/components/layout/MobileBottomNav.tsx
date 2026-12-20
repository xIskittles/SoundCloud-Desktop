import React from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { GalleryVerticalEnd, Home, Library, Search, Settings } from '../../lib/icons';

const TABS = [
  { to: '/home', icon: Home, labelKey: 'mobile.home' },
  { to: '/search', icon: Search, labelKey: 'mobile.search' },
  { to: '/moments', icon: GalleryVerticalEnd, labelKey: 'mobile.moments' },
  { to: '/library', icon: Library, labelKey: 'mobile.library' },
  { to: '/settings', icon: Settings, labelKey: 'mobile.settings' },
] as const;

export const MobileBottomNav = React.memo(function MobileBottomNav() {
  const { t } = useTranslation();

  return (
    <nav
      data-ui="mobile-bottom-nav"
      aria-label={t('mobile.home')}
      className="fixed inset-x-0 bottom-0 z-40 bg-[rgb(var(--surface))] select-none"
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      <div className="grid h-[56px] w-full grid-cols-5 items-center px-1">
        {TABS.map(({ to, icon: Icon, labelKey }) => {
          const label = t(labelKey);
          return (
            <NavLink
              key={to}
              to={to}
              aria-label={label}
              data-ui="mobile-nav-tab"
              className={({ isActive }) =>
                `flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-[8px] px-1 transition-colors duration-100 ${
                  isActive ? 'text-[var(--color-accent)]' : 'text-ink-55 hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={19} strokeWidth={isActive ? 2.2 : 1.8} />
                  <span className="max-w-full truncate text-[10.5px] font-medium leading-none">
                    {label}
                  </span>
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
});
