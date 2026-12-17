import { useEffect } from 'react';
import L from 'leaflet';
import type { ShoppingFeature } from './types';
import { categoryOf } from './shoppingData';
import { facilityIconMarkup } from './facilityIcons';
import { facilityVisitExclusionLabel, mapLocationLabel } from './facilityMapLocation';

export default function ShoppingLayer({ map, features, selected, onSelect }: {
  map: L.Map | null; features: ShoppingFeature[]; selected: string; onSelect: (feature: ShoppingFeature) => void;
}) {
  useEffect(() => {
    if (!map || !features.length) return;
    const group = L.layerGroup().addTo(map);
    const entries = features.map(feature => {
      const bounds = feature.geometry.type === 'Point'
        ? L.latLngBounds([feature.geometry.coordinates[1], feature.geometry.coordinates[0]], [feature.geometry.coordinates[1], feature.geometry.coordinates[0]])
        : L.geoJSON(feature).getBounds();
      return { feature, bounds, center: bounds.getCenter() };
    });
    const activeEntry = entries.find(entry => String(entry.feature.id) === selected);
    let frame = 0;
    const draw = () => {
      const view = map.getBounds().pad(0.15);
      const detailed = map.getZoom() >= 13;
      const visible = entries.filter(entry => view.intersects(entry.bounds));
      const canvas = map.getContainer().getBoundingClientRect();
      const drawer = document.querySelector('.detail-drawer:not([hidden])')?.getBoundingClientRect();
      const maxY = drawer && canvas.width <= 1000 ? drawer.top - canvas.top - 10 : canvas.height - 48;
      const maxX = drawer && canvas.width > 1000 ? drawer.left - canvas.left - 12 : canvas.width - 14;
      const occupied: {x:number;y:number;w:number;h:number}[] = visible.map(entry => {
        const p = map.latLngToContainerPoint(entry.center);
        return {x:p.x-20,y:p.y-31,w:40,h:42};
      });
      for (const element of document.querySelectorAll('.map-panel, .guide-stop-label, .stop-marker.is-selected, .leaflet-control')) {
        const rect = element.getBoundingClientRect();
        if (rect.width && rect.height) occupied.push({ x: rect.left - canvas.left, y: rect.top - canvas.top, w: rect.width, h: rect.height });
      }
      // Read panel positions before removing the previous labels and markers.
      group.clearLayers();
      const collides = (a: {x:number;y:number;w:number;h:number}) => occupied.some(b=>a.x < b.x+b.w+5 && a.x+a.w+5 > b.x && a.y < b.y+b.h+5 && a.y+a.h+5 > b.y);
      let labelsShown = 0;
      const displayed = activeEntry && !visible.includes(activeEntry) ? [...visible, activeEntry] : visible;
      for (const entry of displayed) {
        const { feature, center } = entry;
        const active = entry === activeEntry;
        const category = categoryOf(feature);
        const locationWarning = facilityVisitExclusionLabel(feature) || mapLocationLabel(feature.properties.audit_review?.map_location);
        const markerLabel = `${feature.properties.name}（${category.name}）${locationWarning ? `・${locationWarning}` : ''}`;
        if (!detailed && !active) {
          const marker = L.circleMarker(center, { radius: 4, weight: 1.5, color: '#fff', fillColor: category.color, fillOpacity: 0.95 })
            .on('click', () => onSelect(feature)).addTo(group);
          if (locationWarning) {
            const tooltip = document.createElement('span');
            tooltip.textContent = markerLabel;
            marker.bindTooltip(tooltip);
            marker.getElement()?.setAttribute('aria-label', markerLabel);
          }
          continue;
        }
        if (feature.geometry.type !== 'Point') {
          L.geoJSON(feature, { style: { color: category.color, weight: active ? 3 : 2, fillColor: category.color, fillOpacity: 0.15, dashArray: feature.properties.geometry_kind === 'facility_area' ? '5 4' : undefined } })
            .on('click', () => onSelect(feature)).addTo(group);
        }
        const marker = L.marker(center, {
          icon: L.divIcon({ className: `shop-marker${active ? ' is-selected' : ''}`, html: `<span style="background:${category.color}">${facilityIconMarkup(category.id)}</span>`, iconSize: [30, 36], iconAnchor: [15, 33] }),
          title: markerLabel, keyboard: true,
          zIndexOffset: active ? 900 : 100,
        }).on('click', () => onSelect(feature)).addTo(group);
        marker.getElement()?.setAttribute('aria-label', markerLabel);
        if (active && locationWarning) {
          const tooltip = document.createElement('span');
          tooltip.textContent = locationWarning;
          marker.bindTooltip(tooltip, { permanent: true, direction: 'top', offset: [0, -32] });
        }
        if ((detailed || (active && locationWarning)) && (labelsShown < (canvas.width <= 1000 ? 6 : 12) || active)) {
          const p = map.latLngToContainerPoint(center);
          const width = locationWarning ? 256 : Math.min(168, Math.max(72, feature.properties.name.length * 11 + 24));
          const height = locationWarning ? 42 : 26;
          const offsets = [[20,-18],[-width-20,-18],[-width/2,22],[-width/2,-59],[35,31],[-width-35,31],[35,-64],[-width-35,-64],[16,63],[-width-16,63]];
          const position = offsets.map(([dx,dy])=>({x:p.x+dx,y:p.y+dy,w:width,h:height})).find(r=>r.x>=14 && r.x+r.w<=maxX && r.y>=74 && r.y+r.h<=maxY && !collides(r));
          if (position) {
            labelsShown++;
            occupied.push(position);
            const label = document.createElement('span');
            label.textContent = feature.properties.name;
            label.style.borderColor = category.color;
            if (locationWarning) {
              label.style.height = `${height}px`;
              const name = document.createElement('span');
              name.textContent = feature.properties.name;
              Object.assign(name.style, { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' });
              const warning = document.createElement('span');
              warning.textContent = locationWarning;
              Object.assign(warning.style, { display: 'block', fontSize: '10px' });
              label.replaceChildren(name, warning);
            }
            const end = L.point(Math.max(position.x, Math.min(p.x,position.x+position.w)),Math.max(position.y,Math.min(p.y,position.y+position.h)));
            L.polyline([center,map.containerPointToLatLng(end)],{color:category.color,weight:1,opacity:0.5,interactive:false}).addTo(group);
            const labelMarker = L.marker(center,{icon:L.divIcon({className:'guide-facility-label',html:label,iconSize:[width,height],iconAnchor:[p.x-position.x,p.y-position.y]}),keyboard:false,zIndexOffset:500,title:locationWarning ? markerLabel : feature.properties.name})
              .on('click',()=>onSelect(feature)).addTo(group);
            if (locationWarning) labelMarker.getElement()?.setAttribute('aria-label', markerLabel);
          }
        }
      }
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
    schedule();
    map.on('moveend resize', schedule);
    // Drawer and search height can change without a map movement.
    const panels = new ResizeObserver(schedule);
    document.querySelectorAll('.detail-drawer, .map-panel').forEach(panel => panels.observe(panel));
    return () => { cancelAnimationFrame(frame); panels.disconnect(); map.off('moveend resize', schedule); group.remove(); };
  }, [map, features, selected, onSelect]);
  return null;
}
