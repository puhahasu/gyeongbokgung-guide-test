// Leaflet display. Geometry stays in the placement's local metre coordinates.
import { centroid, dist, rotate } from './geo.js';
import { fromView, screenBearing, toView, turnFor } from './camera.js';
import { STAMPS, shortName, stampArt } from './stamps.js';

const L = window.L;
const blue = '#1657c6';
// Footprints only catch taps: the drawn ground and front views show the buildings.
const footprint = { stroke: false, fillOpacity: 0 };
const palaceEdge = { stroke: false, fill: false, interactive: false };
const leaderStyle = { color: '#637467', weight: 1, interactive: false };
const ART = new URL('../assets/map/gyeongbokgung/', import.meta.url).href;
// Heading-up eases toward the compass every frame instead of jumping at each reading.
const TURN_EASE_MS = 140; // time constant: about two thirds of a change shows within this time
const TURN_START = 1.5; // degrees: a settled map ignores smaller compass wobble
const TURN_SETTLE = 0.2; // degrees: close enough to stop easing
const signedGap = (to, from) => ((to - from + 540) % 360) - 180;
const crs = L.extend({}, L.CRS.Simple, {
  scale: (zoom) => 2 ** (zoom - 17),
  zoom: (scale) => Math.log2(scale) + 17,
});

// Names stand under their building; these have a neighbour or the pond's edge there.
const labelSides = { hamhwadang: [-6, 1], jipgyeongdang: [6, 1], jangandang: [-10, 1], gonnyeonghap: [10, 1] };

// The painted ground: one picture pinned to ground metres that turns with the map, which Leaflet's
// ImageOverlay (always upright) cannot do.
const GroundImage = L.ImageOverlay.extend({
  setPlace(corner, metres, turn) { // corner: the picture's north-west corner in view coordinates
    Object.assign(this, { _corner: L.latLng(corner), _metres: metres, _turn: turn });
    if (this._map) this._reset();
  },
  _reset() {
    const scale = crs.scale(this._map.getZoom());
    this._image.style.width = `${this._metres[0] * scale}px`;
    this._image.style.height = `${this._metres[1] * scale}px`;
    this._place(this._map.latLngToLayerPoint(this._corner), 1);
  },
  _animateZoom(event) {
    this._place(this._map._latLngToNewLayerPoint(this._corner, event.zoom, event.center), this._map.getZoomScale(event.zoom));
  },
  _place({ x, y }, scale) {
    this._image.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale}) rotate(${this._turn}deg)`;
  },
});

function outerLabelPositions(anchor, edge, half, [offsetX, vertical]) {
  const preferred = vertical ? [0, vertical] : [Math.sign(offsetX), 0];
  const directions = [preferred, [-preferred[1], preferred[0]], [preferred[1], -preferred[0]], [-preferred[0], -preferred[1]]];
  const middle = edge.getCenter();
  const candidates = [];
  for (const [rank, [dx, dy]] of directions.entries()) {
    for (const gap of [0, 8, 18, 30]) {
      for (const shift of [0, -9, 9, -18, 18, -30, 30, -46, 46]) {
        const center = dy
          ? L.point(anchor.x + (rank === 0 ? offsetX : 0) + shift, (dy < 0 ? edge.min.y : edge.max.y) + dy * (gap + half.y))
          : L.point((dx < 0 ? edge.min.x : edge.max.x) + dx * (gap + half.x), middle.y + shift);
        candidates.push({ center, rank, gap, shift });
      }
    }
  }
  return candidates.sort((a, b) => (a.rank * 6 + a.gap + Math.abs(a.shift) / 2) - (b.rank * 6 + b.gap + Math.abs(b.shift) / 2));
}

const gapBetween = (a, b) => Math.hypot(
  Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x), Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y));

function labelLeader(edge, label, center) {
  const closest = (bounds, point) => L.point(
    Math.max(bounds.min.x, Math.min(bounds.max.x, point.x)),
    Math.max(bounds.min.y, Math.min(bounds.max.y, point.y)),
  );
  const from = closest(edge, center);
  return [from, closest(label, from)];
}

const WALKED_ON = 20; // metres: more than a standing visitor's position wanders
const IDLE_RETURN_MS = 4000; // after the visitor stops moving the map by hand, it goes back to its home view

export function createMapView(el, { onMapClick, onBuildingClick, onLocate, onTurn, onIdle, onBadge }) {
  const map = L.map(el, { crs, zoomControl: false, minZoom: 14, maxZoom: 20, zoomSnap: 0.05 });
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors');

  // The north arrow doubles as the north-up / heading-up toggle, enabled while there is a compass.
  const north = L.control({ position: 'topright' });
  north.onAdd = () => {
    const button = L.DomUtil.create('button', 'map-north');
    button.type = 'button';
    button.textContent = 'N';
    button.disabled = true;
    button.setAttribute('aria-pressed', 'false');
    L.DomEvent.disableClickPropagation(button);
    L.DomEvent.on(button, 'click', onTurn);
    return button;
  };
  north.addTo(map);
  const northButton = north.getContainer();

  const locate = L.control({ position: 'bottomleft' });
  locate.onAdd = () => {
    const button = L.DomUtil.create('button', 'locate-btn');
    button.type = 'button';
    L.DomEvent.disableClickPropagation(button);
    L.DomEvent.on(button, 'click', onLocate);
    return button;
  };
  locate.addTo(map);
  const locateButton = locate.getContainer();

  // With all six stamps a small badge appears across from "my location"; it opens the certificate.
  const badge = L.control({ position: 'bottomright' });
  let badgeLabel = '';
  badge.onAdd = () => {
    const button = L.DomUtil.create('button', 'map-badge');
    button.type = 'button';
    button.setAttribute('aria-label', badgeLabel);
    button.append(Object.assign(new Image(), { src: stampArt('badge'), alt: '' }));
    L.DomEvent.disableClickPropagation(button);
    L.DomEvent.on(button, 'click', onBadge);
    return button;
  };
  new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(el);

  const buildingsLayer = L.layerGroup().addTo(map);
  map.createPane('ground').style.zIndex = 250;
  map.createPane('buildingArt').style.zIndex = 550; // Above footprints, below building labels.
  map.createPane('way').style.zIndex = 560; // the way to the next place, over the buildings
  map.createPane('visitorHeading').style.zIndex = 574; // the facing beam, just under the dot
  map.createPane('visitorPosition').style.zIndex = 575;
  const positionLayer = L.layerGroup().addTo(map);
  const beam = L.marker([0, 0], {
    pane: 'visitorHeading', interactive: false, keyboard: false,
    icon: L.divIcon({ className: 'visitor-heading', iconSize: [88, 88], html: `<svg viewBox="-44 -44 88 88" aria-hidden="true">
      <defs><radialGradient id="visitor-beam" cx="0" cy="0" r="44" gradientUnits="userSpaceOnUse">
        <stop offset="0.2" stop-color="${blue}" stop-opacity="0.7"/><stop offset="1" stop-color="${blue}" stop-opacity="0.05"/></radialGradient></defs>
      <path d="M0 0 L-22 -38.1 A44 44 0 0 1 22 -38.1 Z" fill="url(#visitor-beam)"/></svg>` }),
  });
  const dot = L.circleMarker([0, 0], { pane: 'visitorPosition', radius: 7, color: '#fff', weight: 2, fillColor: blue, fillOpacity: 1, interactive: false });
  let placement, boundary, buildings = new Map(), selected = null, fix = null;
  let way = null; // local points of the way to the next place
  const wayLines = [{ color: '#fff', weight: 8 }, { color: blue, weight: 4, dashArray: '1 8.5' }]
    .map((style) => L.polyline([], { pane: 'way', interactive: false, ...style }).addTo(map));
  const drawWay = () => { for (const line of wayLines) line.setLatLngs(way ? way.map(ll) : []); };
  let overviewFrom = null; // where the visitor stood when the whole way was shown: the view stays until they walk on
  let home = null; // { zoom, center } the view the map returns to after the visitor looks around
  let facing = null; // true bearing the visitor faces while the compass is fresh, else null
  let turn = 0; // degrees the ground is turned before the camera: 0 north-up, turnFor(heading) heading-up
  let target = 0; // the turn the map eases toward
  let easing = null; // requestAnimationFrame id while easing
  let moving = false; // a drag, zoom or pan is running: turning now would fight it
  let shown = false; // the map has a view to turn
  map.whenReady(() => { shown = true; });
  const reprojections = []; // redraws every layer from its local coordinates after a turn

  const ll = (p) => toView(rotate(p, placement.rotationDeg), turn);
  const local = (latlng) => rotate(fromView(latlng, turn), -placement.rotationDeg);
  const draw = (update) => { reprojections.push(update); update(); };
  map.on('click', (event) => onMapClick(local(event.latlng)));
  map.on('movestart', () => { moving = true; });
  map.on('moveend', () => { moving = false; });

  // A hand-made move (drag, pinch, wheel) starts a quiet timer once the hand is off the map and the
  // map has stopped; any new touch restarts it. Moves the app makes itself never arm it.
  let touching = false, handMoved = false, idleTimer = null;
  const armIdle = () => {
    clearTimeout(idleTimer);
    if (handMoved && !touching && !moving) idleTimer = setTimeout(() => { handMoved = false; onIdle(); }, IDLE_RETURN_MS);
  };
  el.addEventListener('pointerdown', () => { touching = true; clearTimeout(idleTimer); });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { touching = false; armIdle(); }, true);
  el.addEventListener('wheel', () => { handMoved = true; clearTimeout(idleTimer); }, { passive: true });
  map.on('dragstart zoomstart', () => { if (touching) handMoved = true; });
  map.on('moveend', armIdle);
  const showNorth = () => northButton.style.setProperty('--north-angle', `${screenBearing(0, turn)}deg`);
  showNorth();

  // Redraws every layer at a new turn. The visitor's dot, when on screen, keeps its screen spot.
  function turnTo(next) {
    const onScreen = fix && map.getBounds().contains(ll(fix.point));
    const pivot = onScreen ? fix.point : local(map.getCenter());
    const before = map.latLngToContainerPoint(ll(pivot));
    turn = next;
    for (const update of reprojections) update();
    drawPosition();
    map.panBy(map.latLngToContainerPoint(ll(pivot)).subtract(before), { animate: false });
    showNorth();
    layoutLabels();
  }

  function layoutLabels() {
    if (!boundary || !Number.isFinite(map.getZoom())) return;
    const project = (latlng) => map.latLngToLayerPoint(latlng);
    const entries = [...buildings.values()].map((entry) => {
      const anchor = project(entry.center);
      const { offsetWidth, offsetHeight } = entry.button;
      const art = entry.sketch.getBounds();
      const edge = L.bounds(project(art.getNorthWest()), project(art.getSouthEast()));
      return { entry, anchor, edge, size: L.point(offsetWidth, offsetHeight) };
    });

    const placed = [];
    // The six with a stamp first, then the wider building: a crowded map drops the other names before theirs.
    const ordered = [...entries].sort((a, b) => b.entry.main - a.entry.main || b.edge.getSize().x - a.edge.getSize().x);
    const palace = L.bounds(project(boundary.getBounds().getNorthWest()), project(boundary.getBounds().getSouthEast()));
    for (const item of ordered) {
      const { entry, anchor, edge, size } = item;
      const half = size.divideBy(2);
      // One of the six may cover the faint sketch of a building without a stamp rather than stay unnamed.
      const rivals = entry.main ? entries.filter((other) => other.entry.main) : entries;
      const boundsAt = (point) => L.bounds(point.subtract(half), point.add(half));
      const fits = (point) => {
        const bounds = boundsAt(point);
        if (placed.some((other) => bounds.overlaps(other)) || rivals.some((other) => bounds.overlaps(other.edge))) return false;
        const own = gapBetween(bounds, edge); // a name nearer to another building would read as that one's
        return rivals.every((other) => other === item || gapBetween(bounds, other.edge) > own);
      };
      const band = Math.max(palace.getSize().x / 2 + 5, half.x);
      const middleX = palace.getCenter().x;
      const keepWithinMap = (point) => L.point(
        Math.max(middleX - band + half.x, Math.min(middleX + band - half.x, point.x)),
        point.y,
      );
      const center = outerLabelPositions(anchor, edge, half, entry.side)
        .map(({ center }) => keepWithinMap(center)).find(fits);
      // With the whole palace on a phone screen some names find no free spot: they wait for a closer zoom.
      const hidden = !center;
      entry.button.style.visibility = hidden ? 'hidden' : '';
      if (hidden) {
        entry.leader.setLatLngs([]);
        continue;
      }
      const label = boundsAt(center);
      placed.push(label);
      const offset = center.subtract(anchor);
      entry.button.style.setProperty('--label-x', `${offset.x}px`);
      entry.button.style.setProperty('--label-y', `${offset.y}px`);
      const leader = labelLeader(edge, label, center);
      const touching = leader[0].distanceTo(leader[1]) < 8;
      entry.leader.setLatLngs(touching ? [] : leader.map((point) => map.layerPointToLatLng(point)));
    }
  }
  map.on('load', () => requestAnimationFrame(layoutLabels));
  map.on('zoomend', layoutLabels);

  function styleBuilding(id, entry) {
    const isSelected = id === selected;
    for (const art of [entry.sketch, entry.color]) art.getElement()?.classList.toggle('selected', isSelected);
    entry.button.classList.toggle('selected', isSelected);
  }

  return {
    map,
    fit({ top = 0, bottom = 0 } = {}) {
      map.invalidateSize({ pan: false });
      if (boundary) map.fitBounds(boundary.getBounds(), {
        paddingTopLeft: [16, 33 + top],
        paddingBottomRight: [16, 63 + bottom],
        ...(bottom ? { animate: false } : {}),
      });
    },
    // Zooms in by `scale` around the visitor when on screen, else onto `rest` (local coordinates), and
    // keeps that zoom as home: the view goHome() comes back to.
    startHome(scale, point, rest) {
      const zoom = map.getZoom() + Math.log2(scale);
      home = { zoom, center: rest };
      const at = point && ll(point);
      if (at && map.getBounds().contains(at)) map.setZoomAround(at, zoom);
      else map.setView(ll(rest), zoom);
    },
    // Back to the home zoom, on the visitor (centred above a bottom panel `bottom` px tall) or else
    // on the home centre.
    goHome(point, bottom = 0) {
      if (!home) return;
      overviewFrom = null;
      const center = point ? map.unproject(map.project(ll(point), home.zoom).add([0, bottom / 2]), home.zoom) : ll(home.center);
      map.setView(center, home.zoom, { animate: true });
    },
    // Keeps a walking visitor near the middle of the map left above the bottom panel. It stands back
    // while the visitor is looking around by hand (onIdle brings the map back) or the map is moving.
    follow(point, bottom = 0) {
      if (!home || handMoved || touching || moving) return;
      if (overviewFrom && dist(point, overviewFrom) < WALKED_ON) return;
      const { x, y } = map.getSize();
      const at = map.latLngToContainerPoint(ll(point));
      const clear = y - bottom;
      if (Math.abs(at.x - x / 2) < x * 0.25 && Math.abs(at.y - clear / 2) < clear * 0.15) return;
      this.goHome(point, bottom);
    },
    setWay(points) {
      way = points;
      overviewFrom = null;
      drawWay();
    },
    // The whole way in view above a bottom panel, with the visitor; no closer than the home zoom.
    showWay(point, bottom = 0) {
      if (!way) return;
      const ends = [...way, ...(point ? [point] : [])].map(ll);
      if (buildings.has(selected)) ends.push(buildings.get(selected).center);
      map.fitBounds(L.latLngBounds(ends), {
        paddingTopLeft: [48, 96], paddingBottomRight: [48, bottom + 48], maxZoom: home?.zoom, animate: true,
      });
      overviewFrom = point ?? null;
    },
    panTo(point, zoom, bottom = 0) {
      map.setView(ll(point), zoom ?? Math.max(map.getZoom(), 18));
      if (bottom) map.panBy([0, bottom / 2], { animate: false });
    },
    setArea(area, art, list, nextPlacement) {
      placement = nextPlacement;
      buildingsLayer.clearLayers();
      buildings = new Map();
      selected = null;
      reprojections.length = 0;
      boundary = L.polygon([], palaceEdge).addTo(buildingsLayer);
      draw(() => boundary.setLatLngs(area.boundary.map(ll)));
      draw(drawWay);
      for (const apron of area.aprons ?? []) {
        const terrace = L.polygon([], { pane: 'ground', interactive: false, color: '#b9ab90', weight: 1.5, fillColor: '#eadfc6', fillOpacity: 1 }).addTo(buildingsLayer);
        draw(() => terrace.setLatLngs(apron.map(ll)));
      }
      const [west, south, east, northEdge] = art.ground;
      const ground = new GroundImage(`${ART}ground.webp`, [[0, 0], [0, 0]], { pane: 'ground', className: 'map-ground', alt: '' });
      draw(() => ground.setPlace(ll([west, northEdge]), [east - west, northEdge - south], turn + placement.rotationDeg));
      ground.addTo(buildingsLayer);
      // A front view keeps upright when the map turns: only the place it stands on turns. The nearer
      // (lower on screen) building covers the one behind it.
      const drawing = (id, kind, center, options = {}) => {
        const [left, bottom, right, top] = art.halls[id].bounds;
        const layer = L.imageOverlay(`${ART}${id}-${kind}.webp`, [[0, 0], [1, 1]], { pane: 'buildingArt', className: `building-art building-art-${kind}${STAMPS.includes(id) ? ' main' : ''}`, alt: '', ...options }).addTo(buildingsLayer);
        draw(() => {
          const [lat, lng] = ll(center);
          layer.setBounds(L.latLngBounds([lat + bottom - center[1], lng + left - center[0]], [lat + top - center[1], lng + right - center[0]]));
          layer.setZIndex(Math.round(10000 - 10 * lat));
        });
        return layer;
      };
      for (const [id, { bounds: [left, bottom, right, top] }] of Object.entries(art.halls)) {
        if (!list.some((b) => b.id === id)) drawing(id, 'color', [(left + right) / 2, (bottom + top) / 2]); // no guide: always painted
      }
      for (const b of list) {
        const center = centroid(b.footprint);
        const shape = L.polygon([], footprint)
          .on('click', (event) => {
            L.DomEvent.stopPropagation(event);
            onBuildingClick(b.id, local(event.latlng));
          }).addTo(buildingsLayer);
        const button = document.createElement('button');
        button.type = 'button';
        const main = STAMPS.includes(b.id); // has a stamp: its name is clear and carries a small stamp mark
        button.className = main ? 'building-label main' : 'building-label';
        button.dataset.building = b.id;
        L.DomEvent.disableClickPropagation(button);
        button.addEventListener('click', () => onBuildingClick(b.id, center));
        const pin = L.marker([0, 0], { keyboard: false, icon: L.divIcon({ html: button, className: 'label-pin', iconSize: [0, 0] }), zIndexOffset: main ? 10000 : 0 }).addTo(buildingsLayer);
        // Before a visit a pale sketch; the painted view fades in over it after one.
        const tap = { interactive: true, bubblingMouseEvents: false };
        const onTap = (event) => onBuildingClick(b.id, local(event.latlng));
        const entry = {
          button, main, visited: false, center: null,
          sketch: drawing(b.id, 'sketch', center, tap).on('click', onTap),
          color: drawing(b.id, 'color', center, tap).on('click', onTap),
          side: labelSides[b.id] ?? [0, 1], leader: L.polyline([], leaderStyle).addTo(buildingsLayer),
        };
        draw(() => {
          entry.center = ll(center);
          shape.setLatLngs(b.footprint.map(ll));
          pin.setLatLng(entry.center);
        });
        buildings.set(b.id, entry);
      }
    },
    // Heading-up turns the ground so `bearing` (true north degrees) points straight up; north-up
    // (or no compass) turns it back. The map eases there frame by frame.
    setOrientation({ available, headingUp, bearing }) {
      northButton.disabled = !available;
      northButton.setAttribute('aria-pressed', String(available && headingUp));
      facing = available ? bearing : null;
      drawPosition();
      target = available && headingUp ? turnFor(bearing) : 0;
      if (easing || !placement || !shown) return;
      if (target === turn || (target !== 0 && Math.abs(signedGap(target, turn)) < TURN_START)) return;
      let last = performance.now();
      const step = (now) => {
        const gap = signedGap(target, turn);
        const settled = Math.abs(gap) < TURN_SETTLE;
        if (!moving) turnTo(settled ? target : turn + gap * (1 - Math.exp(-(now - last) / TURN_EASE_MS)));
        last = now;
        easing = settled && !moving ? null : requestAnimationFrame(step);
      };
      easing = requestAnimationFrame(step);
    },
    setVisited(ids) {
      for (const [id, entry] of buildings) {
        const visited = ids.has(id);
        if (visited === entry.visited) continue;
        entry.visited = visited;
        entry.color.getElement()?.classList.toggle('visited', visited);
        entry.button.classList.toggle('visited', visited);
      }
    },
    setBadge(on) {
      if (on === Boolean(badge.getContainer()?.isConnected)) return;
      if (on) badge.addTo(map);
      else badge.remove();
    },
    setLanguage(name, { locate, headingUp, openCertificate }) {
      badgeLabel = openCertificate;
      badge.getContainer()?.setAttribute('aria-label', badgeLabel);
      northButton.setAttribute('aria-label', headingUp);
      locateButton.textContent = locate;
      for (const [id, { button }] of buildings) {
        button.textContent = shortName(name(id));
        button.setAttribute('aria-label', name(id));
      }
      layoutLabels();
    },
    select(id) {
      if (selected === id) return;
      const previous = selected;
      selected = id;
      for (const key of [previous, selected]) {
        const item = buildings.get(key);
        if (item) styleBuilding(key, item);
      }
    },
    setPosition(next) {
      fix = next;
      drawPosition();
    },
  };

  // The dot alone, without an accuracy ring; a beam behind it shows the way the visitor faces.
  function drawPosition() {
    if (!fix) return positionLayer.clearLayers();
    if (!positionLayer.hasLayer(dot)) dot.addTo(positionLayer);
    dot.setLatLng(ll(fix.point));
    if (facing == null) return positionLayer.removeLayer(beam);
    beam.setLatLng(ll(fix.point)).addTo(positionLayer);
    beam.getElement().firstElementChild.style.transform = `rotate(${screenBearing(facing, turn)}deg)`;
  }
}
