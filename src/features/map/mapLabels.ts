import type { Language } from '../../utils/geo';

/** What screen readers and tooltips say on MapLibre's own buttons (English unless told otherwise). */
const LABELS: Record<Language, { map: string; zoomIn: string; zoomOut: string; north: string; credits: string; close: string }> = {
  ky: { map: 'Карта', zoomIn: 'Чоңойтуу', zoomOut: 'Кичирейтүү', north: 'Түндүктү өйдө каратуу', credits: 'Картанын булактары', close: 'Жабуу' },
  ru: { map: 'Карта', zoomIn: 'Приблизить', zoomOut: 'Отдалить', north: 'Повернуть на север', credits: 'Источники карты', close: 'Закрыть' },
  en: { map: 'Map', zoomIn: 'Zoom in', zoomOut: 'Zoom out', north: 'Turn north up', credits: 'Map credits', close: 'Close' }
};

export function mapLocale(lang: Language): Record<string, string> {
  const l = LABELS[lang];
  return {
    'Map.Title': l.map,
    'NavigationControl.ZoomIn': l.zoomIn,
    'NavigationControl.ZoomOut': l.zoomOut,
    'NavigationControl.ResetBearing': l.north,
    'AttributionControl.ToggleAttribution': l.credits,
    'Popup.Close': l.close
  };
}

/** The map outlives a language switch, so its buttons are renamed in place. */
export function relabelMap(container: HTMLElement, lang: Language): void {
  const l = LABELS[lang];
  for (const [selector, text] of [
    ['.maplibregl-ctrl-zoom-in', l.zoomIn],
    ['.maplibregl-ctrl-zoom-out', l.zoomOut],
    ['.maplibregl-ctrl-compass', l.north],
    ['.maplibregl-ctrl-attrib-button', l.credits]
  ]) {
    const button = container.querySelector(selector);
    button?.setAttribute('aria-label', text);
    button?.setAttribute('title', text);
  }
  container.querySelector('.maplibregl-canvas')?.setAttribute('aria-label', l.map);
}
