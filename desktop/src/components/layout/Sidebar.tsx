import React, { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { useShallow } from 'zustand/shallow';
import { PanelLeftClose, PanelLeftOpen, Settings } from '../../lib/icons';
import { moveEntry } from '../../lib/layout';
import { usePerfMode } from '../../lib/perf';
import { useOwnTenure } from '../../lib/star-tenure';
import { useLayout } from '../../lib/use-layout';
import { useAppMode } from '../../stores/app-status';
import { useAuthStore } from '../../stores/auth';
import { useSettingsStore } from '../../stores/settings';
import { Avatar } from '../ui/Avatar';
import { useLayoutMenu } from './LayoutMenu';
import { type IconCmp, NAV_ITEMS } from './nav-items';
import {
  IconBox,
  Label,
  ROW,
  sidebarWidth,
  useNarrowWindow,
  useSidebarCollapsed,
} from './SidebarChrome';
import { SidebarMore } from './SidebarMore';
import { SidebarPins } from './SidebarPins';
import { SortableSlot, SortableStack } from './SortableStack';
import { StarCard } from './StarCard';
import { StarBadge, useStarSubscription } from './StarSubscription';

function NavItem({
  to,
  icon: Icon,
  label,
  collapsed,
  title,
  alert,
  badge,
}: {
  to: string;
  icon: IconCmp;
  label: string;
  collapsed: boolean;
  title?: string;
  alert?: boolean;
  badge?: ReactNode;
}) {
  return (
    <NavLink
      to={to}
      title={title}
      data-ui="nav-item"
      className={({ isActive }) =>
        `${ROW} ${collapsed ? 'justify-center' : ''} ${
          isActive
            ? ''
            : alert
              ? 'text-ink bg-accent/[0.1] hover:bg-accent/[0.16]'
              : 'text-ink-55 hover:bg-ink/[0.05]'
        }`
      }
    >
      <IconBox>
        <Icon size={18} strokeWidth={1.8} />
      </IconBox>
      <Label collapsed={collapsed} className="text-[13px] font-medium pr-3">
        {label}
      </Label>
      {badge}
    </NavLink>
  );
}

export const Sidebar = React.memo(() => {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const appMode = useAppMode();
  const collapsed = useSidebarCollapsed();
  const narrow = useNarrowWindow();
  const { toggleSidebar, setLayout } = useSettingsStore(
    useShallow((s) => ({
      toggleSidebar: s.toggleSidebar,
      setLayout: s.setLayout,
    })),
  );
  const layout = useLayout('sidebar');
  const layoutMenu = useLayoutMenu('sidebar');
  const quickMenu = useLayoutMenu('quick');
  const navIds = layout
    .filter((e) => !e.hidden || (e.id === 'offline' && appMode !== 'online'))
    .map((e) => e.id);
  const moveNav = (from: string, to: string) => setLayout('sidebar', moveEntry(layout, from, to));
  const { isPremium } = useStarSubscription();
  const ownTenure = useOwnTenure();
  const perf = usePerfMode();

  const btnCls = `${ROW} text-ink-55 hover:bg-ink/[0.05] cursor-pointer`;

  return (
    <aside
      data-ui="sidebar"
      data-collapsed={collapsed ? '' : undefined}
      onContextMenu={(e) => {
        if (!e.defaultPrevented) layoutMenu.onContextMenu(e);
      }}
      className="relative z-[48] shrink-0 flex flex-col h-full overflow-hidden [@media(max-height:560px)]:overflow-y-auto scrollbar-hide border-r border-[color:var(--border-subtle)] bg-[var(--shell-side)] pb-2 transition-[width] duration-300 ease-[var(--ease-apple)]"
      style={{
        position: 'relative',
      width: sidebarWidth(collapsed),
        transitionDuration: perf.mode === 'light' ? '0ms' : undefined,
      }}
    >
      <nav className="flex flex-col gap-0.5 px-2 pt-2">
        <SortableStack ids={navIds} onMove={moveNav}>
          {navIds.map((id) => {
            const item = NAV_ITEMS[id];
            return (
              <SortableSlot key={id} id={id}>
                <NavItem
                  to={item.to}
                  icon={item.icon}
                  label={t(item.label)}
                  collapsed={collapsed}
                  title={collapsed ? t(item.label) : undefined}
                  alert={id === 'offline' && appMode !== 'online'}
                />
              </SortableSlot>
            );
          })}
        </SortableStack>
      </nav>


      <div
        data-ui="quick-access"
        onContextMenu={quickMenu.onContextMenu}
        className="flex flex-col gap-0.5 flex-[0_1_auto] min-h-0 overflow-y-auto overflow-x-hidden scrollbar-hide [@media(max-height:560px)]:flex-none [@media(max-height:560px)]:overflow-visible px-2 pt-2 pb-2"
      >
        {/* t231: РµРґРёРЅСЃС‚РІРµРЅРЅС‹Р№ СЂР°Р·РґРµР»РёС‚РµР»СЊ/Р·Р°РіРѕР»РѕРІРѕРє С„РёРєСЃРёСЂРѕРІР°РЅРЅРѕР№ РІС‹СЃРѕС‚С‹ 16px вЂ”
            РїСЂРё СЃРІРѕСЂР°С‡РёРІР°РЅРёРё РєРЅРѕРїРєРё РЅРµ РїСЂС‹РіР°СЋС‚ РїРѕ РІРµСЂС‚РёРєР°Р»Рё. */}
        <div className="relative h-4 shrink-0" data-ui="quick-access-head">
          <span
            aria-hidden
            className="absolute left-1/2 top-1/2 h-[2px] w-9 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              background: 'rgb(var(--ink) / 0.35)',
              opacity: collapsed ? 1 : 0,
              transition: 'opacity 200ms ease',
            }}
          />
          <span
            className="absolute inset-0 flex items-center gap-2 overflow-hidden px-2.5 text-[10px] uppercase tracking-[0.12em] text-ink-55 font-semibold whitespace-nowrap"
            style={{ opacity: collapsed ? 0 : 1, transition: 'opacity 200ms ease' }}
          >
            {t('sidebar.quickAccess')}
          </span>
        </div>

        <SidebarPins collapsed={collapsed} />
        <SidebarMore collapsed={collapsed} shown={navIds} />
      </div>

      <div data-ui="sidebar-footer" className="mt-auto flex w-full shrink-0 flex-col gap-0.5 pt-2">
        {!collapsed && (
          <div>
            <StarCard collapsed={collapsed} />
          </div>
        )}
        {!narrow && (
          <button
            type="button"
            onClick={toggleSidebar}
            title={collapsed ? t('nav.expand') : undefined}
            className={btnCls}
          >
            <IconBox>
              {collapsed ? (
                <PanelLeftOpen size={17} strokeWidth={1.9} />
              ) : (
                <PanelLeftClose size={17} strokeWidth={1.9} />
              )}
            </IconBox>
            <Label collapsed={collapsed} className="text-[13px] font-medium pr-3">
              {t('nav.collapse')}
            </Label>
          </button>
        )}

        <NavItem
          to="/settings"
          icon={Settings}
          label={t('nav.settings')}
          collapsed={collapsed}
          title={collapsed ? t('nav.settings') : undefined}
        />

        {user && (
          <NavLink
            to={`/user/${encodeURIComponent(user.urn)}`}
            title={collapsed ? user.username : undefined}
            data-ui="profile"
            className={({ isActive }) =>
              `${ROW} ${collapsed ? 'justify-center' : ''} ${isActive ? '' : 'text-ink-55 hover:bg-ink/[0.05]'}`
            }
          >
            <span className="w-8 shrink-0 flex items-center justify-center">
              <Avatar src={user.avatar_url} alt={user.username} size={26} />
            </span>
            <Label collapsed={collapsed} className="flex items-center gap-1.5 pr-3">
              <span className="text-[13px] text-ink-70 truncate font-medium">{user.username}</span>
              {isPremium && <StarBadge tier={ownTenure?.tier ?? 0} />}
            </Label>
          </NavLink>
        )}
      </div>
      {layoutMenu.menu}
      {quickMenu.menu}
    </aside>
  );
});
