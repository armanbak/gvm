import {
  ArrowCounterClockwise,
  Check,
  CornersOut,
  Drop,
  GridFour,
  Moon,
  PaintBrush,
  Palette,
  Sparkle,
  Sun,
  Swatches,
  TextAa,
  TextT,
  Desktop,
} from '@phosphor-icons/react'
import type {
  AccentColor,
  BackgroundStyle,
  CardStyle,
  CornerStyle,
  FontScale,
  FontWeightChoice,
  HighlightColor,
  MotionChoice,
  TextSize,
  ThemeChoice,
  ThemePack,
  UiDensity,
  UiFont,
} from '@wortschatz/shared'
import { DEFAULT_SETTINGS } from '@wortschatz/shared'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Toggle } from '../../components/ui/Toggle'
import {
  applyAppearance,
  setAccent,
  setBackground,
  setBackgroundAnimated,
  setBackgroundIntensity,
  setCardStyle,
  setClassicDesign,
  setContentFontFamily,
  setContentFontWeight,
  setCorners,
  setCustomAccent,
  setCustomColor,
  setDensity,
  setFabLocked,
  setFontScale,
  setFontFamily,
  setFontWeight,
  setHighlightColor,
  setMotion,
  setShowPersian,
  setTextSize,
  setTheme,
  resetCustomColors,
  setThemePack,
  type CustomColorKey,
} from './settingsSlice'

interface Preset {
  id: string
  name: string
  blurb: string
  pack: ThemePack
  accent: AccentColor
  background: BackgroundStyle
  cardStyle: CardStyle
  corners: CornerStyle
  swatches: [string, string, string]
}

/** Named looks that move every appearance knob at once. */
const PRESETS: Preset[] = [
  {
    id: 'linen',
    name: 'Linen',
    blurb: 'Warm paper, calm indigo',
    pack: 'warm',
    accent: 'indigo',
    background: 'aura',
    cardStyle: 'elevated',
    corners: 'soft',
    swatches: ['#f5f2ec', '#5563c1', '#ffffff'],
  },
  {
    id: 'parchment',
    name: 'Parchment',
    blurb: 'Sand, copper and woven paper',
    pack: 'sand',
    accent: 'copper',
    background: 'linen',
    cardStyle: 'elevated',
    corners: 'soft',
    swatches: ['#f7f1e6', '#a9612f', '#fffdf8'],
  },
  {
    id: 'midnight',
    name: 'Midnight',
    blurb: 'Inky glass, electric violet',
    pack: 'mono',
    accent: 'violet',
    background: 'mesh',
    cardStyle: 'glass',
    corners: 'round',
    swatches: ['#111113', '#b394e6', '#1a1a1e'],
  },
  {
    id: 'neon',
    name: 'Neon',
    blurb: 'Graphite shell, fuchsia signal',
    pack: 'mono',
    accent: 'fuchsia',
    background: 'nebula',
    cardStyle: 'glass',
    corners: 'round',
    swatches: ['#111113', '#d38ad9', '#1a1a1e'],
  },
  {
    id: 'coastal',
    name: 'Coastal',
    blurb: 'Cool slate, ocean blue',
    pack: 'cool',
    accent: 'ocean',
    background: 'aura',
    cardStyle: 'elevated',
    corners: 'soft',
    swatches: ['#f2f5fa', '#2f7fc1', '#ffffff'],
  },
  {
    id: 'nordic',
    name: 'Nordic',
    blurb: 'Grey light, clear sky',
    pack: 'slate',
    accent: 'sky',
    background: 'lagoon',
    cardStyle: 'flat',
    corners: 'sharp',
    swatches: ['#f1f3f6', '#2f8fc4', '#ffffff'],
  },
  {
    id: 'deep-sea',
    name: 'Deep sea',
    blurb: 'Ocean neutrals, teal current',
    pack: 'ocean',
    accent: 'teal',
    background: 'aurora',
    cardStyle: 'elevated',
    corners: 'soft',
    swatches: ['#edf5f7', '#268d8d', '#ffffff'],
  },
  {
    id: 'evergreen',
    name: 'Evergreen',
    blurb: 'Forest neutrals, emerald accents',
    pack: 'forest',
    accent: 'emerald',
    background: 'forest-mist',
    cardStyle: 'elevated',
    corners: 'soft',
    swatches: ['#f2f6f0', '#2f8f63', '#ffffff'],
  },
  {
    id: 'moss',
    name: 'Moss',
    blurb: 'Mint light, quiet lime',
    pack: 'mint',
    accent: 'lime',
    background: 'forest-mist',
    cardStyle: 'flat',
    corners: 'soft',
    swatches: ['#eef7f2', '#6f9a1f', '#ffffff'],
  },
  {
    id: 'blossom',
    name: 'Blossom',
    blurb: 'Blush paper, rose glow',
    pack: 'blush',
    accent: 'rose',
    background: 'sakura',
    cardStyle: 'glass',
    corners: 'round',
    swatches: ['#f9f3f5', '#b8456b', '#ffffff'],
  },
  {
    id: 'lavender',
    name: 'Lavender',
    blurb: 'Plum haze, soft violet',
    pack: 'plum',
    accent: 'violet',
    background: 'dusk',
    cardStyle: 'elevated',
    corners: 'round',
    swatches: ['#f6f1f8', '#7a58b8', '#ffffff'],
  },
  {
    id: 'espresso',
    name: 'Espresso',
    blurb: 'Coffee neutrals, warm amber',
    pack: 'coffee',
    accent: 'amber',
    background: 'linen',
    cardStyle: 'elevated',
    corners: 'soft',
    swatches: ['#f4f0eb', '#b1780f', '#fffdfa'],
  },
  {
    id: 'sunrise',
    name: 'Sunrise',
    blurb: 'Warm paper, coral horizon',
    pack: 'warm',
    accent: 'coral',
    background: 'dawn',
    cardStyle: 'elevated',
    corners: 'soft',
    swatches: ['#f5f2ec', '#c2554f', '#ffffff'],
  },
  {
    id: 'blue-hour',
    name: 'Blue hour',
    blurb: 'Cool dusk, luminous sky',
    pack: 'cool',
    accent: 'sky',
    background: 'dusk',
    cardStyle: 'glass',
    corners: 'soft',
    swatches: ['#f2f5fa', '#2f8fc4', '#ffffff'],
  },
  {
    id: 'terracotta',
    name: 'Terracotta',
    blurb: 'Sand and clay, low sun',
    pack: 'sand',
    accent: 'coral',
    background: 'sunset',
    cardStyle: 'flat',
    corners: 'soft',
    swatches: ['#f7f1e6', '#c2554f', '#fffdf8'],
  },
  {
    id: 'graphite',
    name: 'Graphite',
    blurb: 'Pure neutrals, sharp edges',
    pack: 'mono',
    accent: 'graphite',
    background: 'plain',
    cardStyle: 'flat',
    corners: 'sharp',
    swatches: ['#f4f4f6', '#4b5563', '#ffffff'],
  },
]

/** Neutral palettes offered independently of the named presets. */
const PACKS: { value: ThemePack; label: string; swatches: [string, string, string] }[] = [
  { value: 'warm', label: 'Warm', swatches: ['#f5f2ec', '#e6e1d7', '#1b1f2a'] },
  { value: 'sand', label: 'Sand', swatches: ['#f7f1e6', '#e8dcc8', '#292219'] },
  { value: 'cool', label: 'Cool', swatches: ['#f2f5fa', '#e0e6ef', '#1a2230'] },
  { value: 'slate', label: 'Slate', swatches: ['#f1f3f6', '#e0e4ea', '#1a1f27'] },
  { value: 'ocean', label: 'Ocean', swatches: ['#edf5f7', '#d9e8ec', '#17272b'] },
  { value: 'forest', label: 'Forest', swatches: ['#f2f6f0', '#dfe7d9', '#1d261d'] },
  { value: 'mint', label: 'Mint', swatches: ['#eef7f2', '#d9ebe1', '#17271f'] },
  { value: 'blush', label: 'Blush', swatches: ['#f9f3f5', '#ecdfe5', '#291f24'] },
  { value: 'plum', label: 'Plum', swatches: ['#f6f1f8', '#e8dcee', '#261d2b'] },
  { value: 'coffee', label: 'Coffee', swatches: ['#f4f0eb', '#e6ddd3', '#281f19'] },
  { value: 'mono', label: 'Mono', swatches: ['#f4f4f6', '#e4e4e8', '#1b1b1f'] },
  { value: 'porcelain', label: 'Porcelain', swatches: ['#f8f9fb', '#e4e8ef', '#161b24'] },
  { value: 'ink', label: 'Ink', swatches: ['#eef2f8', '#d9e2ee', '#14202f'] },
  { value: 'pine', label: 'Pine', swatches: ['#eff5f1', '#d9e7de', '#16241d'] },
  { value: 'terra', label: 'Terra', swatches: ['#f7f1ea', '#e9ddce', '#2a2019'] },
  { value: 'lilac', label: 'Lilac', swatches: ['#f4f2f8', '#e2ddef', '#211b2c'] },
]

const ACCENTS: { value: AccentColor; label: string; swatch: string }[] = [
  { value: 'indigo', label: 'Indigo', swatch: '#5563c1' },
  { value: 'ocean', label: 'Ocean', swatch: '#2f7fc1' },
  { value: 'teal', label: 'Teal', swatch: '#268d8d' },
  { value: 'emerald', label: 'Emerald', swatch: '#2f8f63' },
  { value: 'amber', label: 'Amber', swatch: '#b1780f' },
  { value: 'coral', label: 'Coral', swatch: '#c2554f' },
  { value: 'rose', label: 'Rose', swatch: '#b8456b' },
  { value: 'violet', label: 'Violet', swatch: '#7a58b8' },
  { value: 'graphite', label: 'Graphite', swatch: '#4b5563' },
  { value: 'sky', label: 'Sky', swatch: '#2f8fc4' },
  { value: 'lime', label: 'Lime', swatch: '#6f9a1f' },
  { value: 'fuchsia', label: 'Fuchsia', swatch: '#a94bb5' },
  { value: 'copper', label: 'Copper', swatch: '#a9612f' },
  { value: 'iris', label: 'Iris', swatch: '#5f66c8' },
  { value: 'sage', label: 'Sage', swatch: '#5c8a68' },
  { value: 'crimson', label: 'Crimson', swatch: '#b23a48' },
]

const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

const THEME_MODES: {
  value: ThemeChoice
  label: string
  icon: typeof Sun
  window: string
  bar: string
}[] = [
  {
    value: 'light',
    label: 'Light',
    icon: Sun,
    window: '#ffffff',
    bar: '#f5f2ec',
  },
  {
    value: 'dark',
    label: 'Dark',
    icon: Moon,
    window: '#1b1f27',
    bar: '#121419',
  },
  {
    value: 'system',
    label: 'System',
    icon: Desktop,
    window: 'linear-gradient(90deg, #ffffff 0 50%, #1b1f27 50% 100%)',
    bar: 'linear-gradient(90deg, #f5f2ec 0 50%, #121419 50% 100%)',
  },
]

const BACKGROUNDS: { value: BackgroundStyle; label: string; hint: string; className: string }[] = [
  { value: 'plain', label: 'Plain', hint: 'Flat colour', className: 'bg-bg' },
  {
    value: 'aura',
    label: 'Aura',
    hint: 'Soft accent glow',
    className: 'bg-bg bg-[radial-gradient(circle_at_80%_0%,var(--accent-soft),transparent_65%)]',
  },
  {
    value: 'mesh',
    label: 'Mesh',
    hint: 'Colour clouds',
    className:
      'bg-bg bg-[radial-gradient(circle_at_15%_10%,var(--accent-soft),transparent_55%),radial-gradient(circle_at_85%_85%,var(--die-soft),transparent_55%)]',
  },
  {
    value: 'paper',
    label: 'Paper',
    hint: 'Fine dot grain',
    className:
      'bg-bg bg-[radial-gradient(var(--border-strong)_0.6px,transparent_0.6px)] bg-[length:8px_8px]',
  },
  { value: 'grid', label: 'Grid', hint: 'Blueprint lines', className: 'bg-preview-grid' },
  { value: 'dots', label: 'Dots', hint: 'Bold halftone', className: 'bg-preview-dots' },
  { value: 'sunset', label: 'Sunset', hint: 'Warm horizon', className: 'bg-preview-sunset' },
  { value: 'aurora', label: 'Aurora', hint: 'Drifting colour', className: 'bg-preview-aurora' },
  {
    value: 'lagoon',
    label: 'Lagoon',
    hint: 'Green-blue water',
    className:
      'bg-bg bg-[radial-gradient(circle_at_10%_0%,var(--das-soft),transparent_60%),radial-gradient(circle_at_90%_100%,var(--accent-soft),transparent_60%)]',
  },
  {
    value: 'dawn',
    label: 'Dawn',
    hint: 'Peach and rose',
    className:
      'bg-bg bg-[radial-gradient(circle_at_20%_0%,var(--warning-soft),transparent_58%),radial-gradient(circle_at_90%_60%,var(--die-soft),transparent_60%)]',
  },
  {
    value: 'dusk',
    label: 'Dusk',
    hint: 'Violet evening',
    className:
      'bg-bg bg-[radial-gradient(circle_at_80%_0%,var(--accent-soft),transparent_58%),radial-gradient(circle_at_10%_80%,var(--die-soft),transparent_62%)]',
  },
  {
    value: 'sakura',
    label: 'Sakura',
    hint: 'Soft blossom',
    className:
      'bg-bg bg-[radial-gradient(circle_at_15%_0%,var(--die-soft),transparent_58%),radial-gradient(circle_at_85%_90%,var(--warning-soft),transparent_60%)]',
  },
  {
    value: 'nebula',
    label: 'Nebula',
    hint: 'Deep space cloud',
    className:
      'bg-bg bg-[radial-gradient(circle_at_25%_20%,var(--accent-soft),transparent_55%),radial-gradient(circle_at_80%_70%,var(--die-soft),transparent_58%),radial-gradient(circle_at_50%_100%,var(--der-soft),transparent_58%)]',
  },
  {
    value: 'forest-mist',
    label: 'Forest mist',
    hint: 'Green haze',
    className:
      'bg-bg bg-[radial-gradient(circle_at_20%_0%,var(--das-soft),transparent_58%),radial-gradient(circle_at_90%_80%,var(--success-soft),transparent_60%)]',
  },
  {
    value: 'linen',
    label: 'Linen',
    hint: 'Woven texture',
    className:
      'bg-bg bg-[repeating-linear-gradient(0deg,var(--border)_0_1px,transparent_1px_4px),repeating-linear-gradient(90deg,var(--border)_0_1px,transparent_1px_4px)]',
  },
]

const DENSITIES: { value: UiDensity; label: string }[] = [
  { value: 'compact', label: 'Compact' },
  { value: 'cozy', label: 'Cozy' },
  { value: 'airy', label: 'Airy' },
]

const CORNERS: { value: CornerStyle; label: string }[] = [
  { value: 'sharp', label: 'Sharp' },
  { value: 'soft', label: 'Soft' },
  { value: 'round', label: 'Round' },
]

const SCALES: { value: FontScale; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'default', label: 'Default' },
  { value: 'large', label: 'Large' },
  { value: 'xlarge', label: 'Extra large' },
]

const FONTS: { value: UiFont; label: string; stack: string }[] = [
  { value: 'inter', label: 'Inter', stack: "'Inter', ui-sans-serif, sans-serif" },
  { value: 'manrope', label: 'Manrope', stack: "'Manrope Variable', ui-sans-serif, sans-serif" },
  {
    value: 'space-grotesk',
    label: 'Space Grotesk',
    stack: "'Space Grotesk Variable', ui-sans-serif, sans-serif",
  },
  { value: 'dm-sans', label: 'DM Sans', stack: "'DM Sans Variable', ui-sans-serif, sans-serif" },
  { value: 'figtree', label: 'Figtree', stack: "'Figtree Variable', ui-sans-serif, sans-serif" },
  { value: 'outfit', label: 'Outfit', stack: "'Outfit Variable', ui-sans-serif, sans-serif" },
  {
    value: 'plus-jakarta',
    label: 'Plus Jakarta',
    stack: "'Plus Jakarta Sans Variable', ui-sans-serif, sans-serif",
  },
  { value: 'nunito', label: 'Nunito', stack: "'Nunito Variable', ui-sans-serif, sans-serif" },
  { value: 'lora', label: 'Lora', stack: "'Lora Variable', ui-serif, serif" },
  {
    value: 'source-serif',
    label: 'Source Serif',
    stack: "'Source Serif 4 Variable', ui-serif, serif",
  },
  { value: 'system', label: 'System', stack: 'system-ui, sans-serif' },
]

const WEIGHTS: { value: FontWeightChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'regular', label: 'Regular' },
  { value: 'medium', label: 'Medium' },
  { value: 'semibold', label: 'Semi' },
]

const TEXT_SIZES: { value: TextSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'default', label: 'Default' },
  { value: 'large', label: 'Large' },
  { value: 'xlarge', label: 'XL' },
]

const CARD_STYLES: { value: CardStyle; label: string }[] = [
  { value: 'flat', label: 'Flat' },
  { value: 'elevated', label: 'Elevated' },
  { value: 'glass', label: 'Glass' },
]

const MOTIONS: { value: MotionChoice; label: string }[] = [
  { value: 'full', label: 'Full' },
  { value: 'reduced', label: 'Reduced' },
]

const HIGHLIGHT_COLORS: { value: HighlightColor; label: string; swatch: string }[] = [
  { value: 'yellow', label: 'Yellow', swatch: '#d9a441' },
  { value: 'green', label: 'Green', swatch: '#4fae86' },
  { value: 'blue', label: 'Blue', swatch: '#4c7bd9' },
  { value: 'pink', label: 'Pink', swatch: '#d4607a' },
  { value: 'purple', label: 'Purple', swatch: '#8e6bae' },
  { value: 'teal', label: 'Teal', swatch: '#3f9e9e' },
]

function SectionHead({
  icon: Icon,
  title,
  hint,
}: {
  icon: typeof Palette
  title: string
  hint: string
}) {
  return (
    <div className="mb-3 flex items-start gap-2.5">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent-strong">
        <Icon size={17} weight="bold" />
      </span>
      <div>
        <p className="text-md font-semibold leading-tight">{title}</p>
        <p className="mt-0.5 text-sm text-muted">{hint}</p>
      </div>
    </div>
  )
}

function FontPicker({
  label,
  value,
  onChange,
}: {
  label: string
  value: UiFont
  onChange: (font: UiFont) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-1.5">
      {FONTS.map((font) => {
        const active = value === font.value
        return (
          <button
            key={font.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={font.label}
            title={font.label}
            onClick={() => onChange(font.value)}
            className={[
              'min-w-0 rounded-control border px-2 py-1.5 text-left transition-all',
              active
                ? 'border-accent/40 bg-accent-soft/60'
                : 'border-border bg-surface hover:-translate-y-0.5 hover:border-border-strong',
            ].join(' ')}
          >
            <span className="flex items-start justify-between gap-1">
              <span
                className="text-[21px] font-semibold leading-none tracking-tight"
                style={{ fontFamily: font.stack }}
              >
                Aa
              </span>
              {active && <Check size={11} weight="bold" className="shrink-0 text-accent-strong" />}
            </span>
            <span
              className="mt-1 block truncate text-[11px] font-semibold text-muted"
              style={{ fontFamily: font.stack }}
            >
              {font.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Light / dark / system picker, shared by both design modes. */
function ThemeModePicker({
  value,
  onChange,
}: {
  value: ThemeChoice
  onChange: (theme: ThemeChoice) => void
}) {
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
      {THEME_MODES.map((mode) => {
        const active = value === mode.value
        return (
          <button
            key={mode.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={mode.label}
            onClick={() => onChange(mode.value)}
            className={[
              'group relative overflow-hidden rounded-control border text-left transition-all',
              active
                ? 'border-accent/40 bg-accent-soft/60'
                : 'border-border bg-surface hover:-translate-y-0.5 hover:border-border-strong',
            ].join(' ')}
          >
            <span
              aria-hidden="true"
              className="flex h-14 flex-col justify-end p-1.5 sm:h-16 sm:p-2"
              style={{ background: mode.bar }}
            >
              <span
                className="flex h-8 w-full items-end gap-1 rounded-[6px] border border-black/5 p-1.5"
                style={{ background: mode.window }}
              >
                <span className="h-1.5 w-5 rounded-full bg-current opacity-20" />
                <span className="h-1.5 w-3 rounded-full bg-current opacity-10" />
              </span>
            </span>
            <span className="flex min-w-0 items-center gap-1.5 px-2 py-1.5">
              <mode.icon size={14} weight="bold" className="shrink-0" />
              <span className="min-w-0 truncate text-xs font-semibold sm:text-sm">
                {mode.label}
              </span>
            </span>
            {active && (
              <span className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-surface text-accent-strong shadow-sm">
                <Check size={12} weight="bold" />
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/** Reader-highlight swatches, kept available in classic mode too. */
function HighlightPicker({
  value,
  onChange,
}: {
  value: HighlightColor
  onChange: (color: HighlightColor) => void
}) {
  return (
    <div>
      <SectionHead
        icon={Palette}
        title="Highlight colour"
        hint="Used for saved passages in the reader."
      />
      <div role="radiogroup" aria-label="Highlight color" className="flex flex-wrap gap-1.5">
        {HIGHLIGHT_COLORS.map((option) => {
          const active = value === option.value
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={option.label}
              title={option.label}
              onClick={() => onChange(option.value)}
              className={[
                'flex size-9 items-center justify-center rounded-full border-2 transition-all',
                active
                  ? 'scale-110 border-text'
                  : 'border-transparent hover:scale-110 hover:border-border',
              ].join(' ')}
            >
              <span
                className="flex size-7 items-center justify-center rounded-full"
                style={{ backgroundColor: option.swatch }}
              >
                {active && <Check size={14} weight="bold" className="text-white" />}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Fine-grained palette overrides. Empty values fall back to the theme pack. */
function CustomColors() {
  const dispatch = useAppDispatch()
  const settings = useAppSelector((state) => state.settings)
  const rows: { key: CustomColorKey; label: string; fallback: string }[] = [
    { key: 'customBackground', label: 'Background', fallback: '#f5f2ec' },
    { key: 'customSurface', label: 'Cards', fallback: '#ffffff' },
    { key: 'customText', label: 'Text', fallback: '#1b1f2a' },
    { key: 'customBorder', label: 'Borders', fallback: '#e6e1d7' },
  ]
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <SectionHead
          icon={Drop}
          title="Advanced colours"
          hint="Override individual tokens when a preset is not quite right."
        />
        <button
          type="button"
          className="btn btn-ghost min-h-8 shrink-0 px-2 text-xs"
          onClick={() => dispatch(resetCustomColors())}
        >
          Auto
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {rows.map((row) => {
          const value = settings[row.key]
          return (
            <div
              key={row.key}
              className="flex items-center gap-2 rounded-control border border-border bg-surface px-2 py-1.5"
            >
              <input
                type="color"
                aria-label={`${row.label} colour`}
                value={value || row.fallback}
                onChange={(event) =>
                  dispatch(setCustomColor({ key: row.key, value: event.target.value }))
                }
                className="size-6 shrink-0 cursor-pointer appearance-none overflow-hidden rounded-full border border-border bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold">{row.label}</span>
                <span className="block truncate text-[10px] text-muted">{value || 'Theme'}</span>
              </span>
              {value && (
                <button
                  type="button"
                  aria-label={`Reset ${row.label}`}
                  className="text-muted hover:text-text"
                  onClick={() => dispatch(setCustomColor({ key: row.key, value: '' }))}
                >
                  <ArrowCounterClockwise size={13} weight="bold" />
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Appearance studio: theme mode, named presets and every layout knob. */
export function AppearanceSection() {
  const dispatch = useAppDispatch()
  const settings = useAppSelector((state) => state.settings)
  const classicDesign = settings.classicDesign

  const activePreset = PRESETS.find(
    (preset) =>
      preset.pack === settings.themePack &&
      preset.accent === settings.accent &&
      preset.background === settings.background &&
      preset.cardStyle === settings.cardStyle &&
      preset.corners === settings.corners,
  )

  return (
    <section className="card" aria-labelledby="settings-appearance">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="settings-appearance" className="muted-label">
            Appearance
          </h2>
          <p className="mt-1 text-base text-muted">
            Shape the look of every screen. Changes apply instantly and follow you to other devices.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline min-h-9 px-3 text-sm"
          hidden={classicDesign}
          onClick={() => {
            dispatch(setTheme(DEFAULT_SETTINGS.theme))
            dispatch(
              applyAppearance({
                themePack: DEFAULT_SETTINGS.themePack,
                accent: DEFAULT_SETTINGS.accent,
                customAccent: DEFAULT_SETTINGS.customAccent,
                background: DEFAULT_SETTINGS.background,
                cardStyle: DEFAULT_SETTINGS.cardStyle,
                corners: DEFAULT_SETTINGS.corners,
              }),
            )
            dispatch(setDensity(DEFAULT_SETTINGS.density))
            dispatch(setFontScale(DEFAULT_SETTINGS.fontScale))
            dispatch(setFontFamily(DEFAULT_SETTINGS.fontFamily))
            dispatch(setContentFontFamily(DEFAULT_SETTINGS.contentFontFamily))
            dispatch(setFontWeight(DEFAULT_SETTINGS.fontWeight))
            dispatch(setContentFontWeight(DEFAULT_SETTINGS.contentFontWeight))
            dispatch(setTextSize(DEFAULT_SETTINGS.textSize))
            dispatch(setMotion(DEFAULT_SETTINGS.motion))
            dispatch(setBackgroundIntensity(DEFAULT_SETTINGS.backgroundIntensity))
            dispatch(setBackgroundAnimated(DEFAULT_SETTINGS.backgroundAnimated))
            dispatch(resetCustomColors())
          }}
        >
          <ArrowCounterClockwise size={15} weight="bold" />
          Reset
        </button>
      </div>

      <Toggle
        label="Classic design"
        checked={classicDesign}
        onChange={(checked) => dispatch(setClassicDesign(checked))}
      />
      <p className="mt-2 text-sm text-muted">
        Turns off the theme studio and restores the original layout, colours and controls. Theme and
        highlight colour keep working.
      </p>

      <div className="mt-4">
        {classicDesign ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-md">Theme</span>
            <SegmentedControl
              name="theme"
              label="Theme"
              options={THEME_OPTIONS}
              value={settings.theme}
              onChange={(theme) => dispatch(setTheme(theme))}
            />
          </div>
        ) : (
          <>
            <SectionHead icon={Sun} title="Theme" hint="Light, dark or follow your device." />
            <ThemeModePicker
              value={settings.theme}
              onChange={(theme) => dispatch(setTheme(theme))}
            />
          </>
        )}
      </div>

      <div className="my-4 h-px bg-border" />

      {classicDesign ? (
        <HighlightPicker
          value={settings.highlightColor}
          onChange={(color) => dispatch(setHighlightColor(color))}
        />
      ) : (
        <>
          <SectionHead
            icon={Sparkle}
            title="Theme presets"
            hint="A complete look in one tap — you can still tweak it below."
          />
          <div className="grid grid-cols-2 gap-2">
            {PRESETS.map((preset) => {
              const active = activePreset?.id === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    dispatch(
                      applyAppearance({
                        themePack: preset.pack,
                        accent: preset.accent,
                        customAccent: settings.customAccent,
                        background: preset.background,
                        cardStyle: preset.cardStyle,
                        corners: preset.corners,
                      }),
                    )
                  }
                  className={[
                    'group relative flex items-center gap-2.5 rounded-control border p-2 text-left transition-all',
                    active
                      ? 'border-accent/40 bg-accent-soft/50'
                      : 'border-border bg-surface hover:-translate-y-0.5 hover:border-border-strong',
                  ].join(' ')}
                >
                  <span className="flex shrink-0 -space-x-1.5">
                    {preset.swatches.map((color) => (
                      <span
                        key={color}
                        className="size-5 rounded-full border-2 border-surface"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{preset.name}</span>
                    <span className="hidden truncate text-xs text-muted sm:block">
                      {preset.blurb}
                    </span>
                  </span>
                  {active && (
                    <Check
                      size={14}
                      weight="bold"
                      className="ml-auto shrink-0 text-accent-strong"
                    />
                  )}
                </button>
              )
            })}
          </div>

          <div className="my-4 h-px bg-border" />

          <SectionHead
            icon={Palette}
            title="Neutral palette"
            hint="The paper, cards and text underneath every accent."
          />
          <div
            role="radiogroup"
            aria-label="Neutral palette"
            className="grid grid-cols-2 gap-1.5 sm:grid-cols-3"
          >
            {PACKS.map((pack) => {
              const active = settings.themePack === pack.value
              return (
                <button
                  key={pack.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={`Palette: ${pack.label}`}
                  onClick={() => dispatch(setThemePack(pack.value))}
                  className={[
                    'flex items-center gap-2 rounded-control border px-2 py-1.5 text-left transition-all',
                    active
                      ? 'border-accent/40 bg-accent-soft/50'
                      : 'border-border bg-surface hover:border-border-strong',
                  ].join(' ')}
                >
                  <span className="flex shrink-0 -space-x-1">
                    {pack.swatches.map((color) => (
                      <span
                        key={color}
                        className="size-4 rounded-full border-2 border-surface"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold">
                    {pack.label}
                  </span>
                  {active && (
                    <Check size={12} weight="bold" className="shrink-0 text-accent-strong" />
                  )}
                </button>
              )
            })}
          </div>

          <div className="my-4 h-px bg-border" />

          <SectionHead
            icon={Swatches}
            title="Accent"
            hint="Buttons, links, focus rings and active navigation."
          />
          <div
            role="radiogroup"
            aria-label="Accent color"
            className="flex flex-wrap items-center gap-2"
          >
            {ACCENTS.map((accent) => {
              const active = settings.accent === accent.value
              return (
                <button
                  key={accent.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={`Accent: ${accent.label}`}
                  title={accent.label}
                  onClick={() => dispatch(setAccent(accent.value))}
                  className={[
                    'flex size-9 items-center justify-center rounded-full border-2 transition-all',
                    active
                      ? 'scale-110 border-text'
                      : 'border-transparent hover:scale-110 hover:border-border-strong',
                  ].join(' ')}
                >
                  <span
                    className="flex size-7 items-center justify-center rounded-full shadow-inner"
                    style={{ backgroundColor: accent.swatch }}
                  >
                    {active && <Check size={14} weight="bold" className="text-white" />}
                  </span>
                </button>
              )
            })}

            <label
              className={[
                'relative flex h-9 cursor-pointer items-center gap-2 rounded-full border px-2.5 text-xs font-semibold transition-colors',
                settings.accent === 'custom'
                  ? 'border-accent/50 bg-accent-soft text-accent-strong'
                  : 'border-border bg-surface text-muted hover:text-text',
              ].join(' ')}
              title="Custom accent"
            >
              <input
                type="color"
                aria-label="Custom accent color"
                value={settings.customAccent}
                onChange={(event) => {
                  dispatch(setCustomAccent(event.target.value))
                  dispatch(setAccent('custom'))
                }}
                className="size-5 cursor-pointer appearance-none overflow-hidden rounded-full border border-border bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0"
              />
              Custom
            </label>
          </div>

          <div className="my-4 h-px bg-border" />

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <SectionHead icon={Drop} title="Background" hint="What sits behind your content." />
              <div
                role="radiogroup"
                aria-label="Background style"
                className="grid grid-cols-2 gap-2"
              >
                {BACKGROUNDS.map((style) => {
                  const active = settings.background === style.value
                  return (
                    <button
                      key={style.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={style.label}
                      onClick={() => dispatch(setBackground(style.value))}
                      className={[
                        'rounded-control border p-1.5 text-left transition-all',
                        active
                          ? 'border-accent/40 bg-accent-soft/50'
                          : 'border-border bg-surface hover:border-border-strong',
                      ].join(' ')}
                    >
                      <span
                        aria-hidden="true"
                        className={`block h-9 rounded-[7px] border border-border/60 ${style.className}`}
                      />
                      <span className="mt-1.5 flex items-center justify-between px-0.5">
                        <span className="text-xs font-semibold">{style.label}</span>
                        {active && <Check size={12} weight="bold" className="text-accent-strong" />}
                      </span>
                      <span className="block px-0.5 text-[11px] text-muted">{style.hint}</span>
                    </button>
                  )
                })}
              </div>

              <label className="mt-3 block">
                <span className="mb-1 flex items-center justify-between text-xs font-semibold">
                  <span>Intensity</span>
                  <span className="text-muted">
                    {Math.round(settings.backgroundIntensity * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={20}
                  max={150}
                  step={5}
                  value={Math.round(settings.backgroundIntensity * 100)}
                  aria-label="Background intensity"
                  onChange={(event) =>
                    dispatch(setBackgroundIntensity(Number(event.target.value) / 100))
                  }
                  className="w-full accent-[var(--accent)]"
                />
              </label>
              <div className="mt-2">
                <Toggle
                  label="Animate background"
                  checked={settings.backgroundAnimated}
                  onChange={(checked) => dispatch(setBackgroundAnimated(checked))}
                />
              </div>
            </div>

            <div>
              <SectionHead icon={PaintBrush} title="Cards" hint="Surface depth for every panel." />
              <SegmentedControl
                name="card-style"
                label="Card style"
                options={CARD_STYLES}
                value={settings.cardStyle}
                onChange={(value) => dispatch(setCardStyle(value))}
              />
              <div className="mt-4">
                <SectionHead icon={CornersOut} title="Corners" hint="From crisp to pill-soft." />
                <SegmentedControl
                  name="corners"
                  label="Corners"
                  options={CORNERS}
                  value={settings.corners}
                  onChange={(value) => dispatch(setCorners(value))}
                />
              </div>
            </div>

            <div>
              <SectionHead icon={GridFour} title="Density" hint="How much air controls get." />
              <SegmentedControl
                name="density"
                label="Density"
                options={DENSITIES}
                value={settings.density}
                onChange={(value) => dispatch(setDensity(value))}
              />
            </div>

            <div>
              <SectionHead
                icon={TextT}
                title="Text size"
                hint="Scale type without changing spacing."
              />
              <SegmentedControl
                name="text-size"
                label="Text size"
                options={TEXT_SIZES}
                value={settings.textSize}
                onChange={(value) => dispatch(setTextSize(value))}
              />
            </div>
          </div>

          <div className="my-4 h-px bg-border" />

          <SectionHead
            icon={TextAa}
            title="Typography"
            hint="Give the interface and your learning content their own voices."
          />
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <p className="muted-label mb-2">Interface font</p>
              <FontPicker
                label="Interface font"
                value={settings.fontFamily}
                onChange={(font) => dispatch(setFontFamily(font))}
              />
              <p className="muted-label mb-2 mt-3">Interface weight</p>
              <SegmentedControl
                name="interface-weight"
                label="Interface weight"
                options={WEIGHTS}
                value={settings.fontWeight}
                onChange={(value) => dispatch(setFontWeight(value))}
              />
            </div>
            <div>
              <p className="muted-label mb-2">Learning font</p>
              <FontPicker
                label="Learning font"
                value={settings.contentFontFamily}
                onChange={(font) => dispatch(setContentFontFamily(font))}
              />
              <p className="muted-label mb-2 mt-3">Learning weight</p>
              <SegmentedControl
                name="learning-weight"
                label="Learning weight"
                options={WEIGHTS}
                value={settings.contentFontWeight}
                onChange={(value) => dispatch(setContentFontWeight(value))}
              />
            </div>
          </div>

          <div className="mt-5">
            <SectionHead
              icon={GridFour}
              title="Layout scale"
              hint="Scale spacing and chrome together."
            />
            <SegmentedControl
              name="font-scale"
              label="Layout scale"
              options={SCALES}
              value={settings.fontScale}
              onChange={(value) => dispatch(setFontScale(value))}
            />
          </div>

          <div className="my-4 h-px bg-border" />

          <div className="settings-row">
            <SectionHead icon={Sparkle} title="Motion" hint="Animations and transition speed." />
            <SegmentedControl
              name="motion"
              label="Motion"
              options={MOTIONS}
              value={settings.motion}
              onChange={(value) => dispatch(setMotion(value))}
            />
          </div>

          <div className="my-4 h-px bg-border" />

          <CustomColors />

          <div className="mt-4 rounded-control border border-border bg-surface-2/70 p-3">
            <p className="muted-label mb-2">Live preview</p>
            <div className="card-interactive card">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-lg font-bold tracking-tight">
                    die <span className="text-accent-strong">Bibliothek</span>
                  </p>
                  <p className="fa mt-0.5">کتابخانه</p>
                  <p className="mt-1 text-sm text-muted">a place to borrow books and study</p>
                </div>
                <span className="chip bg-das-soft text-das-strong">das</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="btn btn-primary min-h-8 px-3 text-sm">Practise</span>
                <span className="btn btn-outline min-h-8 px-3 text-sm">Details</span>
                <span className="chip bg-accent-soft text-accent-strong">B1</span>
                <span className="chip bg-warning-soft text-warning-strong">starred</span>
              </div>
            </div>
          </div>

          <div className="mt-4 border-t border-border pt-4">
            <HighlightPicker
              value={settings.highlightColor}
              onChange={(color) => dispatch(setHighlightColor(color))}
            />
          </div>
        </>
      )}

      <div className="mt-4 space-y-3 border-t border-border pt-4">
        <Toggle
          label="Show Persian text"
          checked={settings.showPersian}
          onChange={(checked) => dispatch(setShowPersian(checked))}
        />
        <Toggle
          label="Lock action button to bottom-right"
          checked={settings.fabLocked}
          onChange={(checked) => dispatch(setFabLocked(checked))}
        />
      </div>
    </section>
  )
}
