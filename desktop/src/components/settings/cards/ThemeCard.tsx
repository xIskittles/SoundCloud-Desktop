import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Palette, Plus, RotateCcw } from '../../../lib/icons';
import { THEME_PRESETS, useSettingsStore } from '../../../stores/settings';
import { Block, Card, Row } from '../primitives';

const THEME_PRESET_KEYS = ['dark', 'soundcloud', 'ocean', 'forest', 'crimson'] as const;

const PRESET_COLORS = [
  '#f5f5f7',
  '#ff5500',
  '#f43f5e',
  '#a78bfa',
  '#38bdf8',
  '#06b6d4',
  '#34d399',
  '#eab308',
  '#f97316',
  '#ec4899',
];

const PRESET_BGS = ['#0a0a0c', '#080c12', '#070d0a', '#0d080a', '#0b0912', '#100d0a'];

export function ThemeCard() {
  const { t } = useTranslation();
  const accentColor = useSettingsStore((s) => s.accentColor);
  const bgPrimary = useSettingsStore((s) => s.bgPrimary);
  const themePreset = useSettingsStore((s) => s.themePreset);
  const setAccentColor = useSettingsStore((s) => s.setAccentColor);
  const setBgPrimary = useSettingsStore((s) => s.setBgPrimary);
  const setThemePreset = useSettingsStore((s) => s.setThemePreset);
  const accentInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);

  return (
    <Card
      title={t('settings.colors')}
      icon={<Palette size={17} />}
      action={
        <button
          type="button"
          onClick={() => setThemePreset('dark')}
          className="set-btn"
          data-tone="quiet"
        >
          <RotateCcw size={13} />
          {t('settings.resetDefaults')}
        </button>
      }
    >
      <Block>
        <div className="grid w-full grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2.5">
          {THEME_PRESET_KEYS.map((id) => {
            const def = THEME_PRESETS[id];
            return (
              <button
                key={id}
                type="button"
                data-active={themePreset === id}
                onClick={() => setThemePreset(id)}
                className="set-tile"
              >
                <span className="set-tile-art h-12" style={{ backgroundColor: def.preview[1] }}>
                  <span
                    className="absolute top-2.5 left-2.5 h-4 w-4 rounded-full"
                    style={{ backgroundColor: def.preview[0] }}
                  />
                  <span
                    className="absolute right-2.5 bottom-2 left-2.5 h-4 rounded-[5px]"
                    style={{ backgroundColor: def.preview[2] }}
                  />
                </span>
                <span className="set-tile-label text-center">{t(`settings.theme_${id}`)}</span>
              </button>
            );
          })}
          <button
            type="button"
            data-active={themePreset === 'custom'}
            onClick={() => setThemePreset('custom')}
            className="set-tile"
          >
            {themePreset === 'custom' ? (
              <span className="set-tile-art h-12" style={{ backgroundColor: bgPrimary }}>
                <span
                  className="absolute top-2.5 left-2.5 h-4 w-4 rounded-full"
                  style={{ backgroundColor: accentColor }}
                />
                <span className="absolute right-2.5 bottom-2 left-2.5 h-4 rounded-[5px] bg-white/[0.10]" />
              </span>
            ) : (
              <span className="set-tile-art flex h-12 items-center justify-center border border-dashed border-[color:var(--shell-line-hi)] text-ink-45">
                <Plus size={16} />
              </span>
            )}
            <span className="set-tile-label text-center">{t('settings.themeCustom')}</span>
          </button>
        </div>
      </Block>
      {themePreset === 'custom' && (
        <>
          <Row
            title={t('settings.accentColor')}
            value={<span className="set-chip font-mono uppercase">{accentColor}</span>}
            stacked
          >
            <div className="flex flex-wrap items-center gap-2.5">
              {PRESET_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={color}
                  onClick={() => setAccentColor(color)}
                  className={`h-7 w-7 cursor-pointer rounded-full outline-offset-2 transition-[outline-color] duration-150 ${
                    accentColor.toLowerCase() === color
                      ? 'outline-2 outline-ink'
                      : 'outline-2 outline-transparent'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
              <button
                type="button"
                aria-label={t('settings.themeCustom')}
                onClick={() => accentInputRef.current?.click()}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-dashed border-[color:var(--shell-line-hi)] text-ink-45 transition-colors duration-150 hover:text-ink"
              >
                <Plus size={13} />
              </button>
            </div>
          </Row>
          <Row
            title={t('settings.backgroundColor')}
            value={<span className="set-chip font-mono uppercase">{bgPrimary}</span>}
            stacked
          >
            <div className="flex flex-wrap items-center gap-2.5">
              {PRESET_BGS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={color}
                  onClick={() => setBgPrimary(color)}
                  className={`h-7 w-7 cursor-pointer rounded-full border border-white/15 outline-offset-2 transition-[outline-color] duration-150 ${
                    bgPrimary.toLowerCase() === color
                      ? 'outline-2 outline-ink'
                      : 'outline-2 outline-transparent'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
              <button
                type="button"
                aria-label={t('settings.backgroundColor')}
                onClick={() => bgInputRef.current?.click()}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-dashed border-[color:var(--shell-line-hi)] text-ink-45 transition-colors duration-150 hover:text-ink"
              >
                <Plus size={13} />
              </button>
            </div>
          </Row>
        </>
      )}
      <input
        ref={accentInputRef}
        type="color"
        value={accentColor}
        onChange={(e) => setAccentColor(e.target.value)}
        className="sr-only"
      />
      <input
        ref={bgInputRef}
        type="color"
        value={bgPrimary}
        onChange={(e) => setBgPrimary(e.target.value)}
        className="sr-only"
      />
    </Card>
  );
}
