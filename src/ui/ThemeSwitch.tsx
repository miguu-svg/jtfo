/**
 * Darstellung wählen: Hell, Dunkel oder Auto (folgt dem System). Die Wahl gilt auf diesem Gerät
 * für Startseite, Planer und Handy-Ansicht gleichermaßen (siehe setTheme in uiState).
 */
import { Icon, Segmented } from './kit';
import { setTheme, useTheme, type ThemeChoice } from './uiState';

const OPTIONS: { value: ThemeChoice; icon: string; text: string; title: string }[] = [
  { value: 'light', icon: 'sun', text: 'Hell', title: 'Helles Design' },
  { value: 'dark', icon: 'moon', text: 'Dunkel', title: 'Dunkles Design' },
  { value: 'system', icon: 'monitor', text: 'Auto', title: 'Auto: wie das System' },
];

/** `labels`: Text neben den Symbolen zeigen (sonst nur Symbole, Text für Screenreader). */
export function ThemeSwitch({ labels = false, className }: { labels?: boolean; className?: string }) {
  const theme = useTheme();
  return (
    <Segmented
      label="Darstellung"
      className={`theme-switch ${labels ? 'theme-switch-labels' : ''} ${className ?? ''}`}
      value={theme}
      onChange={setTheme}
      options={OPTIONS.map((o) => ({
        value: o.value,
        title: o.title,
        label: (
          <span className="inline-flex items-center gap-1.5">
            <Icon name={o.icon} size={16} />
            {labels ? <span>{o.text}</span> : <span className="sr-only">{o.text}</span>}
          </span>
        ),
      }))}
    />
  );
}
