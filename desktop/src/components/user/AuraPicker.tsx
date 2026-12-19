import React from 'react';
import { useTranslation } from 'react-i18next';
import { AURAS, type Aura } from '../../lib/aura';
import { Sparkles } from '../../lib/icons';

interface AuraPickerProps {
  aura: Aura;
  onPickAura: (a: Aura) => void;
  customHex: string;
  onPickCustom: (hex: string) => void;
}

function AuraPickerImpl({ aura, onPickAura, customHex, onPickCustom }: AuraPickerProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-[var(--surface-ctrl)]">
      <span className="px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-ink-30 flex items-center gap-1.5">
        <Sparkles size={11} /> {t('user.auraTitle')}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {AURAS.map((a) => {
          const active = a.id === aura.id;
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onPickAura(a)}
              title={a.name}
              className={`relative w-7 h-7 rounded-lg cursor-pointer transition-transform duration-200 hover:scale-110 ${
                active ? 'outline-2 outline-offset-2 outline-ink' : ''
              }`}
              style={{
                background: `conic-gradient(from 0deg, ${a.orbs[0]}, ${a.orbs[1]}, ${a.orbs[2]}, ${a.orbs[0]})`,
              }}
            />
          );
        })}
        <label
          className={`relative w-7 h-7 rounded-lg cursor-pointer transition-transform duration-200 hover:scale-110 overflow-hidden ${
            aura.id === 'custom' ? 'outline-2 outline-offset-2 outline-ink' : ''
          }`}
          title={t('user.auraCustom')}
          style={{
            background:
              'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #06b6d4, #6366f1, #ec4899, #ef4444)',
          }}
        >
          <input
            type="color"
            value={customHex}
            onChange={(e) => onPickCustom(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer"
          />
          <span className="absolute inset-0 flex items-center justify-center pointer-events-none text-white">
            <Sparkles size={12} />
          </span>
        </label>
      </div>
    </div>
  );
}

export const AuraPicker = React.memo(AuraPickerImpl);
