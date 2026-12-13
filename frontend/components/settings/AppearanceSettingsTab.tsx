import React from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { Theme } from '../../App';
import {
  AccentTintChoice,
  InterfaceDensity,
  SettingsState,
  SurfaceThemeChoice,
} from './settingsTypes';
import {
  GlassSegmentedControl,
  GlassToggleSwitch,
  SettingsGroupCard,
  SettingsRow,
} from './SettingsPrimitives';

interface AppearanceSettingsTabProps {
  appearance: SettingsState['appearance'];
  appTheme?: Theme;
  onToggleAppTheme?: () => void;
  onUpdate: (patch: Partial<SettingsState['appearance']>) => void;
}

const THEME_CARDS: Array<{
  id: SurfaceThemeChoice;
  title: string;
  subtitle: string;
  bgPreview: string;
  cardPreview: string;
  accentBar: string;
}> = [
  {
    id: 'liquid_glass_dark',
    title: 'Liquid Glass Dark',
    subtitle: 'Translucent chrome & warm depth',
    bgPreview: 'bg-[#090A0E]',
    cardPreview: 'bg-[#181B22]/90 border-white/15',
    accentBar: 'bg-[#F59E0B]',
  },
  {
    id: 'high_contrast_dark',
    title: 'High-Contrast Exam Dark',
    subtitle: 'Crisp matte slate for marathon reading',
    bgPreview: 'bg-[#050507]',
    cardPreview: 'bg-[#121318] border-white/25',
    accentBar: 'bg-[#FAFAFA]',
  },
  {
    id: 'light_mode',
    title: 'Light Mode',
    subtitle: 'Clean daylight workspace surface',
    bgPreview: 'bg-[#F3F4F6]',
    cardPreview: 'bg-white border-black/15',
    accentBar: 'bg-[#D97706]',
  },
];

const ACCENT_SWATCHES: Array<{
  id: AccentTintChoice;
  label: string;
  colorClass: string;
}> = [
  { id: 'warm_amber', label: 'Warm Amber', colorClass: 'bg-[#F59E0B]' },
  { id: 'pure_monochrome', label: 'Pure Monochrome', colorClass: 'bg-[#E4E4E7]' },
  { id: 'slate_indigo', label: 'Slate Indigo', colorClass: 'bg-[#818CF8]' },
  { id: 'emerald', label: 'Emerald', colorClass: 'bg-[#22C55E]' },
];

export const AppearanceSettingsTab: React.FC<AppearanceSettingsTabProps> = ({
  appearance,
  appTheme,
  onToggleAppTheme,
  onUpdate,
}) => {
  const handleSelectSurfaceTheme = (choice: SurfaceThemeChoice) => {
    onUpdate({ surfaceTheme: choice });
    if (onToggleAppTheme && appTheme) {
      if (choice === 'light_mode' && appTheme === 'dark') {
        onToggleAppTheme();
      } else if (choice !== 'light_mode' && appTheme === 'light') {
        onToggleAppTheme();
      }
    }
    toast.success(
      `Surface theme set to ${THEME_CARDS.find((c) => c.id === choice)?.title || choice}`
    );
  };

  return (
    <div className="space-y-6">
      {/* Surface Theme Preview Cards */}
      <SettingsGroupCard
        title="Surface Theme"
        description="Pick the canvas tone best suited for daytime revision or late-night mock tests."
        noDivide
      >
        <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {THEME_CARDS.map((card) => {
            const active = appearance.surfaceTheme === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => handleSelectSurfaceTheme(card.id)}
                className={`rounded-[16px] p-3 border text-left transition-colors ${
                  active
                    ? 'bg-[rgba(245,158,11,0.08)] border-[#F59E0B]/45'
                    : 'settings-glass-well hover:border-white/[0.16]'
                }`}
              >
                {/* Miniature UI Preview */}
                <div
                  className={`h-20 rounded-[10px] p-2.5 border border-white/[0.08] flex flex-col justify-between ${card.bgPreview}`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`w-8 h-1.5 rounded-full ${card.accentBar}`} />
                    {active && (
                      <span className="w-4 h-4 rounded-full bg-[#F59E0B] text-[#0B0C0F] flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                      </span>
                    )}
                  </div>
                  <div className={`h-8 rounded-md border p-1.5 flex items-center gap-1.5 ${card.cardPreview}`}>
                    <span className="w-3 h-3 rounded-full bg-current opacity-20" />
                    <span className="flex-1 h-1.5 rounded-full bg-current opacity-20" />
                  </div>
                </div>

                <p className="text-xs font-semibold text-[#F4F4F5] mt-2.5">{card.title}</p>
                <p className="text-[11px] text-[#71717A] mt-0.5 leading-snug">{card.subtitle}</p>
              </button>
            );
          })}
        </div>
      </SettingsGroupCard>

      {/* Signature Accent Tint */}
      <SettingsGroupCard
        title="Signature Accent Tint"
        description="Restrained primary highlight used for active controls, tabs, and band targets."
      >
        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <span className="text-sm font-medium text-[#F4F4F5]">Accent Swatch</span>
          <div className="flex items-center gap-3 flex-wrap">
            {ACCENT_SWATCHES.map((sw) => {
              const active = appearance.accentTint === sw.id;
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => onUpdate({ accentTint: sw.id })}
                  className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-full border text-xs transition-colors ${
                    active
                      ? 'bg-white/[0.1] border-white/[0.25] text-[#F4F4F5]'
                      : 'settings-glass-well text-[#A1A1AA] hover:text-[#F4F4F5]'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded-full ${sw.colorClass} ring-1 ring-white/25 flex items-center justify-center`}
                  >
                    {active && <Check className="w-2.5 h-2.5 text-[#0B0C0F]" strokeWidth={2.8} />}
                  </span>
                  <span>{sw.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </SettingsGroupCard>

      {/* Layout & Accessibility */}
      <SettingsGroupCard
        title="Layout & Accessibility"
        description="Adjust spacing density, glass translucency, motion physics, and shortcut hints."
      >
        <SettingsRow
          label="Interface Density"
          description="Comfortable spacing vs tighter rows for high-density data inspection."
          control={
            <GlassSegmentedControl<InterfaceDensity>
              value={appearance.density}
              onChange={(density) => onUpdate({ density })}
              layoutId="settingsDensityPill"
              options={[
                { id: 'Comfortable', label: 'Comfortable' },
                { id: 'Compact', label: 'Compact' },
              ]}
            />
          }
        />

        <SettingsRow
          label="Reduce Glass Transparency"
          description="Increases card opacity for higher text contrast and lower GPU load."
          control={
            <GlassToggleSwitch
              checked={appearance.reduceGlassTransparency}
              onChange={(reduceGlassTransparency) =>
                onUpdate({ reduceGlassTransparency })
              }
              ariaLabel="Reduce Glass Transparency"
            />
          }
        />

        <SettingsRow
          label="Reduce Spring Motion & Animations"
          description="Replaces elastic spring transitions with instant crossfades."
          control={
            <GlassToggleSwitch
              checked={appearance.reduceSpringMotion}
              onChange={(reduceSpringMotion) => onUpdate({ reduceSpringMotion })}
              ariaLabel="Reduce Spring Motion & Animations"
            />
          }
        />

        <SettingsRow
          label="Show Keyboard Shortcut Hints (⌘K)"
          description="Displays shortcut keycaps inside search bars and live speaking controls."
          control={
            <GlassToggleSwitch
              checked={appearance.showShortcutHints}
              onChange={(showShortcutHints) => onUpdate({ showShortcutHints })}
              ariaLabel="Show Keyboard Shortcut Hints"
            />
          }
        />
      </SettingsGroupCard>
    </div>
  );
};
