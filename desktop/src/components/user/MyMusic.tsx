import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Compass, Library } from '../../lib/icons';

const LINKS = [
  { to: '/library', icon: Library, label: 'nav.library' },
  { to: '/discover', icon: Compass, label: 'nav.discover' },
] as const;

export function MyMusic() {
  const { t } = useTranslation();

  return (
    <section data-ui="my-music" className="panel mt-6 p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-45">
          {t('user.myMusic')}
        </h2>
        <nav className="flex flex-wrap gap-2">
          {LINKS.map(({ to, icon: Icon, label }) => (
            <Link key={to} to={to} className="chip-pill">
              <Icon size={14} aria-hidden="true" />
              {t(label)}
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}
