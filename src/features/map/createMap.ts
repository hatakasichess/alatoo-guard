import maplibregl from 'maplibre-gl';

/**
 * A map, or null when the device gives no WebGL (old phones, a switched-off or crashed graphics
 * driver). MapLibre throws then, and an error thrown in an effect takes the whole app down: the
 * timer and SOS with it.
 */
export function createMap(options: maplibregl.MapOptions & { container: HTMLElement }): maplibregl.Map | null {
  try {
    return new maplibregl.Map(options);
  } catch (error) {
    if (!/webgl/i.test(String(error instanceof Error ? error.message : error))) throw error;
    // MapLibre has already filled the container by the time it fails
    options.container.replaceChildren();
    options.container.classList.remove('maplibregl-map');
    return null;
  }
}
