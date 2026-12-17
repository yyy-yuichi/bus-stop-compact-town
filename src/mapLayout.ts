import L from 'leaflet';

// Reading innerHeight immediately after Leaflet writes its layers forces a
// synchronous layout of the whole page. The detail drawer only depends on
// viewport dimensions. Keep the same padding on resize and on bfcache restore.
let viewportHeight = 0;
function measureViewport() { viewportHeight = window.innerHeight; }
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  measureViewport();
  window.addEventListener('resize', measureViewport, true);
  window.addEventListener('pageshow', measureViewport);
}

function contentOptions(detail: boolean, maxZoom?: number): L.FitBoundsOptions {
  const mobile = window.matchMedia('(max-width: 1000px)').matches;
  return {
    paddingTopLeft: mobile ? [18, 68] : [340, 24],
    paddingBottomRight: mobile ? [18, detail ? Math.min(viewportHeight * 0.48, 430) + 28 : 50] : [detail ? 410 : 36, 45],
    maxZoom,
  };
}

export function fitContent(map: L.Map, bounds: L.LatLngBounds, detail = false, maxZoom?: number) {
  // setView (inside fitBounds) cancels a pending flyTo, so overview always wins.
  map.fitBounds(bounds, { ...contentOptions(detail, maxZoom), animate: false });
}

export function focusContent(map: L.Map, bounds: L.LatLngBounds, maxZoom: number) {
  map.flyToBounds(bounds, {
    ...contentOptions(true, maxZoom),
    animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    duration: 0.6,
  });
}
