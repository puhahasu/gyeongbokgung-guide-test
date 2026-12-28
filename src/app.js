// Controller: holds state, turns sensor readings into judgments, opens building guides and records visits.

import { AREA_DEFAULTS, createDwell, locateBuilding } from './areas.js';
import { centroid, dist, normDeg, toGeo, toLocal } from './geo.js';
import { JUDGE_DEFAULTS, PARAMS_VERSION, judge } from './judge.js';
import { createMapView } from './map-view.js';
import { requestHeadingPermission, watchHeading, watchPosition } from './sensors.js';
import { exportPayload, isRealPlacement, statsByTest, testContext } from './stats.js';
import { clearAll, loadSetting, loadVisits, requestPersistence, saveSetting, saveVisit } from './store.js';
import { withZones } from './zones.js';
import { REGION_DEFAULTS, buildRegions } from './regions.js';
import { createStorySheet } from './story-sheet.js';
import { languageCopy, locationCopy } from './copy.js';
import { OFFER_NEXT, nextStop } from './next.js';
import { SCENES, START, pointAlong } from './walk.js';
import { STAMPS, allStamped, completedAt, shortName, stampArt } from './stamps.js';
import { drawCertificate, playStamp, preloadStamps, stampSlots } from './stamp-screens.js';

const $ = (sel) => document.querySelector(sel);
const params = new URLSearchParams(location.search);
const preview = params.get('preview') === '1';
const walking = !preview && params.get('walk') === '1'; // the virtual visit (src/walk.js); it keeps no records
// index.html decides the language before any module loads (saved choice, else the browser's).
let language = Object.hasOwn(languageCopy, document.documentElement.lang) ? document.documentElement.lang : 'ko';
const copy = () => languageCopy[language];

// Readings older than this are treated as missing rather than silently reused.
const MAX_FIX_AGE = 30_000;
// The map grows this much past the start screen (zoom +2, on the 0.05 zoomSnap). Deoksugung uses 1.74; the start
// screen fits a palace over twice as wide here, so 4 brings buildings to about the same size on screen.
const START_ZOOM_IN = 4;
const MAX_HEADING_AGE = 3_000;

const state = {
  area: null,
  mapArt: null,
  areaHash: '',
  buildings: [],
  regions: null, // which building's ground each point is (src/regions.js)
  buildingGuide: {},
  englishGuide: {},
  palaceStory: null, // { ko, en }: { title, summary, paragraphs }
  photos: null, // null until loaded, including when a request failed
  placement: null,
  mode: 'sim',
  sim: { point: null, accuracy: 10 }, // no heading: simulation judges by position only
  gps: { fix: null, error: null, stop: null, centered: false, lastAt: 0, staleBefore: 0, droppedCached: false, watchedAt: 0, lastFixAt: 0 },
  compass: { reading: null, stop: null, denied: false, startedAt: 0 },
  placing: false, // the placement bar is open: map taps move the layout
  headingUp: false, // the visitor asked for a heading-up map; it turns only while there is a compass reading
  visits: [], // records: area openings (and shots from before 2026-10-20), metadata only
};

let dwell = createDwell(AREA_DEFAULTS.dwellMs);
// A new test (mode or placement) or a reset starts the wait over, so standing still re-opens nothing stale.
const rearm = () => (dwell = createDwell(AREA_DEFAULTS.dwellMs));

let selectedBuilding = null;
let activeGuide = null;
let here = null; // the building the visitor is located at, by the latest judgment, whatever is on screen
let guideFrom = null; // where the visitor was when the shown guide opened: walking on from there switches it
let goal = null; // the next place the visitor chose to walk to: { id, minutes, way }, its way drawn on the map
let doneAt = null; // the building where the visitor asked for just the map: its guide stays away until they walk on
let returnToCompactGuide = false;
let locationEntry = null;
const storySheet = createStorySheet($('#palace-story'), {
  expandOnContentTap: true,
  onExpand: () => showStory(),
  onCollapse: () => leaveStory(),
  // The story never closes by hand: it is the map's resting panel, with no other way back to it.
  // × (shown only when expanded), Escape and the dialog's cancel all fold it back to its compact rest.
  onDismiss: () => leaveStory(),
  labels: () => ({ readMore: copy().readMore, collapse: copy().collapseStory, close: copy().collapseStory }),
});
const guideSheet = createStorySheet($('#card'), {
  building: true,
  expandOnContentTap: true,
  onExpand: () => {
    guideSheet.expand();
    history.pushState({ guide: activeGuide, compactGuide: true }, '');
  },
  onCollapse: () => {
    returnToCompactGuide = true;
    history.back();
  },
  onDismiss: leaveGuide,
  labels: () => ({ readMore: copy().readMore, collapse: copy().collapseGuide, close: copy().collapseGuide }),
});

const view = createMapView($('#map'), {
  onMapClick: tapMap,
  onBuildingClick: selectBuilding,
  onBadge: () => showCertificate(),
  onLocate() {
    const obs = observe();
    if (obs) return view.panTo(obs.point, undefined, storySheet.inset() + guideSheet.inset());
    if (state.mode === 'gps') requestLocation();
    else showLocationEntry('intro');
  },
  // The visitor looked around by hand and let go: back to the home zoom, on them if located.
  onIdle() {
    if (locationEntry || state.placing) return;
    view.goHome(observe()?.point, storySheet.inset() + guideSheet.inset());
  },
  onTurn() {
    state.headingUp = !state.headingUp;
    const obs = observe();
    if (state.headingUp && obs) view.panTo(obs.point, undefined, storySheet.inset() + guideSheet.inset());
    refresh();
  },
});

function tapMap(point) {
  if (state.placing) return placeAt(toGeo(state.placement, point));
  if (locationEntry) return;
  if (activeGuide) closeGuide();
  selectedBuilding = null;
  view.select(null);
  setGoal(null);
  if (state.mode === 'sim' && !walking) state.sim.point = point;
  refresh();
  restStory();
}

function selectBuilding(id, point) {
  if (state.placing) return tapMap(point);
  if (locationEntry) showLocationEntry(null);
  if (storySheet.stage() === 'compact') storySheet.close();
  if (goal && id !== goal.id) setGoal(null);
  // Every written guide can be read from anywhere; only its stamp waits for a visit (openBuilding).
  if (openedKeys().has(id) || (hasGuide(id) && id !== goal?.id)) return showGuide(id);
  if (activeGuide) closeGuide();
  selectedBuilding = id;
  view.select(id);
  refresh();
}

// Preview mode can place a simulated visitor at the building's normal viewing spot: the middle of
// a viewing zone on its own ground (광화문's street-side zone is outside the palace).
function stepInto(id) {
  const spots = state.buildings.find((b) => b.id === id).zones.map(centroid);
  state.sim.point = spots.find((p) => state.regions.ownerAt(p) === id);
  refresh();
}

// ---- the virtual visit: ?walk=1 -------------------------------------------------

let walkTimer = null;

function clearScene() {
  clearInterval(walkTimer);
  setGoal(null);
  doneAt = null;
  if (activeGuide) closeGuide();
  selectedBuilding = null;
  view.select(null);
}

function playScene(scene) {
  const { path, seconds, opened = [], guide } = scene;
  const place = (share) => {
    state.sim.point = pointAlong(path, share);
    refresh();
  };
  clearScene();
  state.visits = opened.map((id) => ({ id: makeId(), kind: 'open', at: new Date().toISOString(), mode: state.mode, placement: structuredClone(state.placement), buildingId: id, placeId: id }));
  state.sim.point = path[0];
  if (locationEntry) leaveLocationEntry();
  dwell = createDwell(AREA_DEFAULTS.dwellMs);
  refresh();
  if (guide) showGuide(guide);
  view.goHome(path[0], guideSheet.inset()); // even if the map was moved by hand
  const began = performance.now();
  walkTimer = setInterval(() => {
    const share = (performance.now() - began) / 1000 / seconds;
    if (share >= 1) clearInterval(walkTimer);
    place(share);
  }, 100);
  markScene(scene);
}

// Straight to the end of the drawn way, or to a building tapped on the map, where the guide opens at once.
function arriveAtGoal() {
  state.sim.point = goal.way.at(-1);
  dwell = createDwell(0);
  refresh();
}

function arriveAt(id) {
  dwell = createDwell(0);
  stepInto(id);
}

function walkRestart() {
  clearScene();
  state.visits = [];
  state.sim.point = START;
  enterMap();
  refresh();
  markScene(null);
}

function markScene(scene) {
  const old = scene && !state.buildingGuide[scene.to].looks; // its new text is not in the app yet
  $('#walk-title').textContent = scene ? scene.title + (old ? ' (예전 글)' : '') : '숫자를 누르면 그 장면으로 가요';
  [...$('#walk-scenes').children].forEach((button, i) => button.setAttribute('aria-pressed', String(!!scene && SCENES[i] === scene)));
}

function renderWalk() {
  if (!walking) return;
  $('#walk-bar').hidden = false;
  const button = (text, label, go) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = text;
    el.setAttribute('aria-label', label);
    el.addEventListener('click', go);
    return el;
  };
  $('#walk-scenes').replaceChildren(
    ...SCENES.map((scene, i) => button(i + 1, `${i + 1}. ${scene.title}`, () => playScene(scene))),
    button('처음', '처음 화면', walkRestart),
  );
  markScene(null);
}

// ---- placement: where the layout sits on the ground ---------------------------

const placementKey = () => `placement:${state.area.id}`;
const realPlacement = () => ({ anchor: { ...state.area.anchor }, rotationDeg: 0 });
const isReal = (p) => isRealPlacement(p, state.area.anchor);
const validPlacement = (p) => Number.isFinite(p?.anchor?.lat) && Number.isFinite(p?.anchor?.lng) && Number.isFinite(p?.rotationDeg);

// The local frame moves with the layout: a simulated point stays at the same spot in the palace.
function setPlacement(next, { save = true } = {}) {
  state.placement = next;
  if (save) saveSetting(placementKey(), next);
  view.setArea(state.area, state.mapArt, state.buildings, next);
  view.setLanguage(buildingName, copy());
  view.select(selectedBuilding);
  $('#rotation').value = next.rotationDeg;
  $('#rotation-out').textContent = next.rotationDeg;
  const offKm = dist(toLocal(realPlacement(), next.anchor), [0, 0]) / 1000;
  $('#placement-status').textContent = isReal(next)
    ? `실제 위치 (${state.area.name})`
    : `옮김 · 실제 위치에서 ${offKm.toFixed(1)}km · 회전 ${next.rotationDeg}°`;
  rearm();
  refresh();
}

// Placing happens on the map itself (a bar over it), so the layout stays visible while it moves.
const fitUnderBar = () => view.fit({
  top: state.placing ? $('#place-bar').offsetHeight : 0,
  bottom: storySheet.inset(),
});

function startPlacing() {
  $('#settings').close();
  state.placing = true;
  document.body.classList.add('placing');
  $('#place-bar').hidden = false;
  view.map.doubleClickZoom.disable(); // every tap places; a double tap must not also zoom
  // First placement in a park: the layout is still kilometres away, so start where the tester is.
  const obs = state.mode === 'gps' && observe();
  if (obs && dist(obs.point, [0, 0]) > 500) view.panTo(obs.point, 17);
  else fitUnderBar();
  refresh();
}

function stopPlacing() {
  if (!state.placing) return;
  state.placing = false;
  document.body.classList.remove('placing');
  $('#place-bar').hidden = true;
  view.map.doubleClickZoom.enable();
  saveSetting(placementKey(), state.placement);
  refresh();
}

// A tapped spot is already in view; only a jump to the GPS position refits the map.
function placeAt({ lat, lng }, { fit = false } = {}) {
  setPlacement({ anchor: { lat, lng }, rotationDeg: state.placement.rotationDeg });
  if (fit) fitUnderBar();
  toast(`${state.area.name} 중심을 옮겼어요 — 다 맞추면 완료`, true);
}

// The placement bar's "내 위치를 중심으로" and the preview's one-tap action both land here.
function placeOnMe() {
  const fix = state.gps.fix;
  if (!fix || Date.now() - fix.receivedAt > MAX_FIX_AGE) return toast(copy().noFix);
  if (fix.accuracy > PLACE_MAX_ACCURACY) {
    view.panTo(toLocal(state.placement, fix), 17);
    return toast(`위치 오차가 커요(±${Math.round(fix.accuracy)}m) — 지도를 내 위치(파란 점)로 옮겼어요. 내가 선 곳을 탭하거나, 오차가 줄면 다시 누르세요`);
  }
  placeAt(fix, { fit: true });
}

// Settings and the preview's action (offered near the real palace) both land here.
function resetPlacement() {
  if (isReal(state.placement)) return toast(`이미 ${state.area.name} 실제 위치예요`);
  if (!confirm(`건물 배치를 ${state.area.name} 실제 위치로 되돌릴까요? 지금 옮긴 배치는 사라져요.`)) return;
  setPlacement(realPlacement());
  view.fit();
  toast(`${state.area.name} 실제 위치로 되돌렸어요`);
}

// ---- observation: what the sensors say right now -------------------------

// The compass reading while it is recent; only the GPS mode has one.
function freshHeading(now = Date.now()) {
  const r = state.mode === 'gps' ? state.compass.reading : null;
  return r && now - r.at <= MAX_HEADING_AGE ? r : null;
}

// Raw world values plus their local-frame form, or null without a usable position.
// heading.value is a TRUE-north bearing (magnetic readings are corrected by the
// area's declination); simulation has none, so it judges by position only.
function observe() {
  if (state.mode === 'map') return null;
  const now = Date.now();
  let fix;
  if (state.mode === 'sim') {
    if (!state.sim.point) return null;
    const g = toGeo(state.placement, state.sim.point);
    fix = { lat: g.lat, lng: g.lng, accuracy: state.sim.accuracy, at: now, receivedAt: now };
  } else {
    fix = state.gps.fix;
    if (!fix || now - fix.receivedAt > MAX_FIX_AGE) return null;
  }
  const heading = freshHeading(now);
  return {
    fix,
    heading,
    point: toLocal(state.placement, fix),
    localHeading: heading ? normDeg(heading.value - (state.placement.rotationDeg || 0)) : null,
    at: now,
  };
}

// Both judgments every time: locateBuilding (areas.js) weighs the position candidates by the
// position+heading judgment when there is a heading; both are recorded so they can be compared later.
// The live check reuses results while inputs are unchanged (heading in 2° steps); an opening is
// recorded with an exact judgment.
const cache = { position: { key: '', result: null }, heading: { key: '', result: null } };
function cached(slot, key, compute) {
  if (cache[slot].key !== key) cache[slot] = { key, result: compute() };
  return cache[slot].result;
}

function judgeBoth(obs, { preview = false } = {}) {
  const input = { buildings: state.buildings, regions: state.regions, position: obs.point, accuracy: obs.fix.accuracy };
  const posKey = `${obs.point.map((v) => v.toFixed(1))}|${obs.fix.accuracy.toFixed(1)}`;
  const position = preview ? cached('position', posKey, () => judge(input)) : judge(input);
  let heading = null;
  if (obs.localHeading !== null) {
    if (preview) {
      const h = Math.round(obs.localHeading / 2) * 2;
      heading = cached('heading', `${posKey}|${h}`, () => judge({ ...input, heading: h }));
    } else {
      heading = judge({ ...input, heading: obs.localHeading });
    }
  }
  return { position, heading };
}

const currentTest = () => testContext({ mode: state.mode === 'map' ? 'gps' : state.mode, placement: state.placement, blind: false }, state.area.anchor);
const currentOpenings = () => state.visits.filter((v) => v.kind === 'open' && testContext(v, state.area.anchor) === currentTest());
const visitedBuilding = (v) => state.buildings.some((b) => b.id === v.buildingId) ? v.buildingId : null;
// The buildings the visitor has stood at. Reading a guide from afar adds nothing here.
const openedKeys = () => new Set(currentOpenings().map(visitedBuilding).filter(Boolean));
const hasGuide = (id) => Object.hasOwn(state.buildingGuide, id);

let previewAction = null;

function renderMapSheet(obs) {
  if (activeGuide || locationEntry) {
    $('#map-sheet').hidden = true;
    previewAction = null;
    return;
  }
  let main = '';
  let sub = '';
  let action = null;
  const buildingSelected = Boolean(selectedBuilding && !state.placing);
  if (buildingSelected) {
    main = buildingName(selectedBuilding);
    const going = goal?.id === selectedBuilding;
    sub = going ? copy().onTheWay.replace('{walk}', walkText(goal.minutes)) : copy().guideSoon;
    if (walking) action = { label: copy().tryHere, run: going ? arriveAtGoal : () => arriveAt(selectedBuilding) };
    if (preview && state.mode === 'sim') action = { label: copy().tryHere, run: () => stepInto(selectedBuilding) };
  } else if (state.gps.denied && state.mode === 'gps') {
    main = copy().denied;
  } else if (preview && state.mode === 'gps' && obs && !state.placing) {
    const far = farFromLayout(obs);
    if (far) [main, sub, action] = far;
  }
  $('#map-sheet').hidden = !main;
  $('#map-sheet').classList.toggle('building-preview', buildingSelected);
  $('#preview-close').hidden = !buildingSelected;
  if ($('#preview-main').textContent !== main) $('#preview-main').textContent = main;
  if ($('#preview-sub').textContent !== sub) $('#preview-sub').textContent = sub;
  $('#preview-sub').hidden = !sub;
  $('#preview-action').hidden = !action;
  previewAction = action?.run ?? null;
  if (action && $('#preview-action').textContent !== action.label) $('#preview-action').textContent = action.label;
}

function closeBuildingPreview(event) {
  const building = selectedBuilding;
  selectedBuilding = null;
  view.select(null);
  setGoal(null);
  renderMapSheet(observe());
  restStory();
  if (event.type === 'keydown' || event.detail === 0) {
    document.querySelector(`.building-label[data-building="${building}"]`)?.focus({ preventScroll: true });
  }
}

function refresh() {
  const obs = observe();
  if (locationEntry === 'pending') {
    if (state.gps.denied) showLocationEntry('denied');
    else if (state.gps.error || (obs && obs.fix.accuracy > POOR_ACCURACY)) showLocationEntry('failed');
    else if (obs) leaveLocationEntry();
  }
  if (locationEntry === 'failed' && obs?.fix.accuracy <= POOR_ACCURACY) leaveLocationEntry();
  const judged = obs && !state.placing && obs.fix.accuracy <= POOR_ACCURACY && !farFromLayout(obs);
  const { current, p, aimed } = judged ? locateBuilding(judgeBoth(obs, { preview: true })) : { current: null, p: 0, aimed: false };
  here = current;
  if (current && current !== doneAt) doneAt = null;
  // A compact panel (story or guide) leaves the map in view, so the dwell keeps running under it.
  const watching = !document.hidden && !$('#map').inert && !document.querySelector('dialog[open]:not([data-stage="compact"])');
  const ready = dwell.update(watching ? current : null, Date.now(), aimed ? AREA_DEFAULTS.aimedSpeedup : 1);
  noticeArrival(current, obs, p, aimed);
  const opened = openedKeys();
  view.setVisited(opened);
  view.setBadge(allStamped(opened) && !stamping); // after the sixth stamp has come down
  renderCardStamp(opened);
  view.setPosition(obs && { point: obs.point });
  const heading = freshHeading();
  view.setOrientation({ available: !!heading, headingUp: state.headingUp, bearing: heading?.value });
  renderMapSheet(obs);
  if (obs && !locationEntry && !state.placing && !farFromLayout(obs) && guideSheet.stage() !== 'expanded' && storySheet.stage() !== 'expanded') {
    view.follow(obs.point, storySheet.inset() + guideSheet.inset());
  }
  if (ready && !opened.has(ready)) openBuilding(ready, obs, p, aimed);
  // Near a building already opened, its guide takes the bottom: over the resting story, or over another
  // guide once the visitor has walked on from where that guide opened (not over one they tapped to read).
  else if (ready && ready !== doneAt && !activeGuide && !selectedBuilding && !locationEntry) showGuide(ready);
  else if (ready && activeGuide && ready !== activeGuide && ready !== guideFrom) showGuide(ready);
}

// The full text covers the map, so its guide never changes under the reader. When they have walked on to
// another building meanwhile (the same wait as for opening one), a line under the guide says so; tapping it
// goes there. Walking back takes the line away.
let arrival = null; // { key, obs, p, aimed } of the building reached while reading
const arrivalDwell = createDwell(AREA_DEFAULTS.dwellMs);

function noticeArrival(current, obs, p, aimed) {
  const reading = !document.hidden && activeGuide && guideSheet.stage() === 'expanded';
  const reached = arrivalDwell.update(reading ? current : null, Date.now(), aimed ? AREA_DEFAULTS.aimedSpeedup : 1);
  if (reached) setArrival(reached !== activeGuide && reached !== guideFrom ? { key: reached, obs, p, aimed } : null);
  else if (arrival && !document.hidden && !reading) setArrival(null);
}

function setArrival(next) {
  if (arrival?.key === next?.key) return;
  arrival = next;
  renderNext();
}

const walkText = (minutes) => copy().walk.replace('{n}', minutes);

// The one line at the foot of a guide: the building just reached while reading. With OFFER_NEXT also the next place
// to see, and after the last one the way back to the map (none for a building off the suggested route).
function renderNext() {
  const stop = OFFER_NEXT && activeGuide ? nextStop(activeGuide, openedKeys()) : undefined;
  const line = arrival ? { id: arrival.key, small: copy().arrivedAction, big: copy().arrived.replace('{name}', buildingName(arrival.key)), run: goToArrival }
    : stop ? { id: stop.id, small: copy().nextPlace.replace('{walk}', walkText(stop.minutes)), big: buildingName(stop.id), run: () => goToNext(stop) }
      : stop === null ? { small: copy().lastPlace, big: copy().lastAction, run: () => goToNext(null) } : null;
  $('#card-next').hidden = !line;
  $('#card').toggleAttribute('data-next', !!line);
  if (!line) return $('#card-next').replaceChildren();
  const make = (tag, props, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };
  const button = make('button', { type: 'button', className: arrival ? 'reached' : '' },
    make('span', {}, make('small', { textContent: line.small }), make('b', { textContent: line.big })));
  const photo = state.photos?.[line.id];
  if (photo) button.prepend(make('img', { alt: '', src: photoUrl(photo).href }));
  button.addEventListener('click', line.run);
  $('#card-next').replaceChildren(button);
}

function setGoal(stop) {
  if (goal === stop) return;
  goal = stop;
  view.setWay(stop?.way ?? null);
}

// From a guide to the map: the way to the next place with its name below, or just the map after the last one.
function goToNext(stop) {
  const reading = guideSheet.stage() === 'expanded' && history.state?.guide;
  closeGuide();
  if (reading) history.back(); // the entry the full text had added; nothing is left for popstate to fold
  setGoal(stop);
  if (!stop) {
    doneAt = here;
    view.goHome(observe()?.point);
    return restStory();
  }
  selectBuilding(stop.id);
  view.showWay(observe()?.point, $('#map-sheet').offsetHeight);
}

function goToArrival() {
  const { key, obs, p, aimed } = arrival;
  arrival = null; // the guide shown next draws its own line
  if (openedKeys().has(key)) showGuide(key);
  else openBuilding(key, obs, p, aimed);
  if (history.state?.guide) { // the entry the full text had added; popstate finds the panel compact already
    returnToCompactGuide = true;
    history.back();
  }
  refresh();
}

// Sensor events arrive many times a second; redraw at most ~5 times a second.
let refreshQueued = false, lastRefresh = 0;
function scheduleRefresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  setTimeout(() => {
    refreshQueued = false;
    lastRefresh = performance.now();
    refresh();
  }, Math.max(0, 200 - (performance.now() - lastRefresh)));
}
// The dwell, ages and staleness move on even without sensor events (a still visitor, a simulated point).
setInterval(() => state.area && scheduleRefresh(), 500);

// ---- sensors ----------------------------------------------------------------

const GPS_ERRORS = { 1: '위치 권한이 거부됐어요 — 안내대로 허용한 뒤 새로고침해 주세요', 2: '위치를 확인할 수 없어요', 3: '위치 응답이 늦어요 — 계속 시도 중' };
const POOR_ACCURACY = 50; // meters; beyond this no building can be told apart
const FAR_FROM_LAYOUT = 700; // meters from the layout centre; beyond this nothing opens
const CACHED_FIX_AGE = 120_000; // ms by the fix's own clock; generous for clock skew
const GPS_RETRIED = '위치를 다시 요청했어요 — 잠시 기다려 주세요';
const PLACE_MAX_ACCURACY = 30; // meters; centering the layout on a worse fix misplaces it

function startGps() {
  if (state.gps.stop) return;
  if (!window.isSecureContext) {
    state.gps.error = 'HTTPS 주소에서만 위치를 쓸 수 있어요';
    return;
  }
  state.gps.watchedAt = Date.now();
  state.gps.stop = watchPosition(
    (fix) => {
      if (document.hidden) return;
      // After the page was hidden, a fix stamped no later than the last one seen before
      // hiding is a cached pre-lock position (iOS replays it on resume): ignore it.
      if (fix.at <= state.gps.staleBefore) return;
      // A first fix stamped minutes ago is a cached position handed over at start-up. Drop it
      // once only, so a phone with a wrong clock still gets positions after that.
      if (!state.gps.lastAt && !state.gps.droppedCached && Date.now() - fix.at > CACHED_FIX_AGE) {
        state.gps.droppedCached = true;
        state.gps.staleBefore = Math.max(state.gps.staleBefore, fix.at); // a restarted watch may hand it over again
        return;
      }
      state.gps.lastAt = fix.at;
      state.gps.lastFixAt = fix.receivedAt;
      state.gps.fix = fix;
      state.gps.error = null;
      state.gps.denied = false;
      if (!state.gps.centered) {
        state.gps.centered = true;
        const point = toLocal(state.placement, fix);
        if (dist(point, [0, 0]) < 2000 && !locationEntry && storySheet.stage() !== 'compact') view.panTo(point);
      }
      scheduleRefresh();
    },
    (err) => {
      state.gps.error = GPS_ERRORS[err.code] ?? err.message;
      if (err.code === 1) {
        // denied: the watch is dead; a later tap on ◎ or a mode switch retries
        state.gps.stop?.();
        state.gps.stop = null;
        state.gps.denied = true;
      }
      scheduleRefresh();
    },
  );
}

function stopGps() {
  state.gps.stop?.();
  Object.assign(state.gps, { stop: null, fix: null, error: null, denied: false, centered: false, lastAt: 0, staleBefore: 0, droppedCached: false, watchedAt: 0, lastFixAt: 0 });
}

// A watch can go quiet without any error (e.g. after the page sat in the background). Restart one
// that has delivered nothing for MAX_FIX_AGE. A new watch first hands over the last known position
// with its old timestamp (as on resume), so everything up to the last fix seen counts as stale.
function restartQuietGps() {
  if (!state.gps.stop || Date.now() - Math.max(state.gps.lastFixAt, state.gps.watchedAt) <= MAX_FIX_AGE) return false;
  state.gps.stop();
  state.gps.stop = null;
  state.gps.staleBefore = Math.max(state.gps.staleBefore, state.gps.lastAt);
  state.gps.error = null; // a new attempt: an old "응답이 늦어요" no longer describes it
  startGps();
  return true;
}

// Must be called synchronously inside a tap handler (iOS permission prompt).
function startCompass() {
  if (state.compass.stop) return;
  requestHeadingPermission().then((perm) => {
    if (state.mode !== 'gps') return;
    if (perm !== 'granted') {
      state.compass.denied = true;
      return scheduleRefresh();
    }
    state.compass.denied = false;
    state.compass.startedAt ||= Date.now();
    state.compass.stop ??= watchHeading((h) => {
      const declination = state.area.declination ?? 0;
      state.compass.reading = { ...h, magnetic: h.value, value: normDeg(h.value + declination), declination, at: Date.now() };
      scheduleRefresh();
    });
  });
}

function stopCompass() {
  state.compass.stop?.();
  Object.assign(state.compass, { stop: null, reading: null, startedAt: 0 });
}

function setMode(mode) {
  state.mode = mode;
  document.body.classList.toggle('mode-gps', mode === 'gps');
  for (const option of document.querySelectorAll('input[name="mode"]')) option.checked = option.value === mode;
  if (mode === 'gps') {
    startCompass();
    startGps();
  } else {
    stopGps();
    stopCompass();
  }
  rearm();
  refresh();
}


function showLocationEntry(stage) {
  locationEntry = stage;
  $('#location-entry').hidden = !stage;
  if (!stage) return;
  const [title, message, action] = locationCopy[language][stage];
  $('#location-entry-title').textContent = title;
  $('#location-entry-message').textContent = message;
  $('#location-entry-stamps').hidden = stage !== 'intro';
  renderEntryStamps();
  $('#location-entry-map-only').hidden = stage !== 'failed' && stage !== 'denied'; // a way on without location
  $('#location-entry-action').hidden = !action;
  if (action) $('#location-entry-action').textContent = action;
  renderMapSheet(observe());
}

const renderEntryStamps = () => state.area && $('#location-entry-stamps').replaceChildren(...stampSlots(openedKeys(), buildingName));

// Every way past the start screen lands here; the map then zooms in from the whole-palace view.
function leaveLocationEntry() {
  showLocationEntry(null);
  preloadStamps();
  view.startHome(START_ZOOM_IN, observe()?.point, state.area.startPoint);
  restStory();
}

function requestLocation() {
  if (locationEntry === 'pending') return;
  if (storySheet.stage() === 'compact') storySheet.close();
  if (activeGuide) closeGuide();
  selectedBuilding = null;
  view.select(null);
  stopGps();
  showLocationEntry('pending');
  setMode('gps');
}

// ---- opening an area -------------------------------------------------------

const makeId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const summarize = (r) => r && { best: r.best, ranked: r.ranked, margin: r.margin, sigma: r.sigma };

// FNV-1a of the building data: ties each record to the exact geometry it was judged on.
function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// Records the moment a building opens (raw position and heading, both judgments, every parameter —
// enough to re-judge offline later), redraws, and shows its card.
function openBuilding(key, obs, p, aimed) {
  const j = judgeBoth(obs);
  const record = {
    id: makeId(),
    kind: 'open',
    at: new Date(obs.at).toISOString(),
    mode: state.mode,
    fix: { ...obs.fix, ageMs: obs.at - obs.fix.receivedAt },
    heading: obs.heading && { ...obs.heading, ageMs: obs.at - obs.heading.at },
    placement: structuredClone(state.placement),
    area: { id: state.area.id, hash: state.areaHash },
    paramsVersion: PARAMS_VERSION,
    params: structuredClone(JUDGE_DEFAULTS),
    regionParams: structuredClone(REGION_DEFAULTS),
    areaParams: structuredClone(AREA_DEFAULTS),
    judgments: { position: summarize(j.position), heading: summarize(j.heading) },
    used: obs.heading ? 'position*heading' : 'position', // position weighted by heading when there is one (areas.js)
    aimed, // the heading agreed at that moment, so the dwell ran faster
    buildingId: key,
    placeId: key,
    placeP: p, // the building's combined chance (locateBuilding) in the live judgment that opened it
    blind: false,
  };
  state.visits.push(record);
  view.setVisited(openedKeys());
  if (!walking) persist(record);
  navigator.vibrate?.(80);
  const stamps = STAMPS.includes(key);
  if (stamps) stamping = key;
  showGuide(key);
  if (stamps) giveStamp(key);
}

// ---- stamps ----------------------------------------------------------------------

let stamping = null; // the building whose stamp is coming down now: its small one waits for it on the photo
const cardStamp = Object.assign(new Image(), { className: 'stamp card-stamp', alt: '' });
cardStamp.addEventListener('error', () => { cardStamp.hidden = true; }); // no broken picture over the photo

// On the guide's photo the small stamp of a building already visited; under an unvisited one's summary, how to get it.
function renderCardStamp(opened = openedKeys()) {
  const id = activeGuide;
  const owned = STAMPS.includes(id) && opened.has(id);
  $('#card').toggleAttribute('data-stamped', owned);
  if (owned) {
    if (cardStamp.dataset.building !== id) Object.assign(cardStamp, { src: stampArt(id), hidden: false }).dataset.building = id;
    cardStamp.style.visibility = stamping === id ? 'hidden' : '';
    if (!cardStamp.isConnected) $('#card-photo').append(cardStamp);
  } else cardStamp.remove();
  const note = $('#card-stamp-note');
  note.hidden = !STAMPS.includes(id) || owned;
  const text = state.mode === 'map' ? copy().stampNoteNoLocation : copy().stampNote;
  if (note.textContent !== text) note.textContent = text;
}

async function giveStamp(id) {
  const label = copy().stampGot.replace('{name}', buildingName(id));
  const last = allStamped(openedKeys());
  const shown = await playStamp($('#stamp-moment'), id, label, () => (!last && activeGuide === id ? cardStamp : null));
  if (stamping === id) stamping = null;
  renderCardStamp();
  if (!shown) toast(label, true); // the picture did not come: still say so, never let a stamp pass unnoticed
  if (!last || !allStamped(openedKeys())) return;
  $('#stamps-done-list').replaceChildren(...stampSlots(openedKeys(), buildingName));
  $('#stamps-done').showModal();
}

// An iPad calls itself a Mac, but a Mac has no touch screen.
const isIPhone = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let certificate = null; // { key, file, url }: drawn once per language and day

async function showCertificate() {
  const date = completedAt(currentOpenings())?.toLocaleDateString(language === 'ko' ? 'ko-KR' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  if (!date) return;
  const { certificate: title, certificateFrom: from } = copy();
  const key = `${language} ${date}`;
  try {
    if (certificate?.key !== key) {
      const picture = await drawCertificate({ title, titleArt: language === 'ko' ? 'title-ko' : null, name: (id) => shortName(buildingName(id)), date, from });
      if (certificate) URL.revokeObjectURL(certificate.url);
      const file = new File([picture], 'gyeongbokgung-certificate.png', { type: 'image/png' });
      certificate = { key, file, url: URL.createObjectURL(file) };
    }
  } catch {
    return toast(copy().certificateError);
  }
  const { file, url } = certificate;
  const label = title.replace('\n', ' ');
  $('#certificate').setAttribute('aria-label', label);
  Object.assign($('#certificate-picture'), { src: url, alt: `${label}. ${STAMPS.map(buildingName).join(', ')}. ${date}` });
  Object.assign($('#certificate-save'), { href: url, download: file.name });
  // An iPhone puts a downloaded picture in Files, never in Photos. Only its share window ("Save Image") or a long press
  // on the picture gets it there, so on an iPhone that window is the one button.
  const canSend = Boolean(navigator.canShare?.({ files: [file] }));
  $('#certificate-save').hidden = isIPhone;
  $('#certificate-send').hidden = !canSend;
  $('#certificate-send').className = isIPhone ? 'primary' : 'secondary';
  $('#certificate-send').textContent = isIPhone ? copy().saveOrSend : copy().sendImage;
  $('#certificate-hint').hidden = !isIPhone;
  $('#certificate-hint').textContent = canSend ? copy().saveHint : copy().pressHint;
  $('#stamps-done').close();
  if (!$('#certificate').open) $('#certificate').showModal();
}

function sendCertificate() {
  navigator.share({ files: [certificate.file] }).catch((e) => {
    if (e.name !== 'AbortError') toast(copy().certificateError); // AbortError: the visitor closed the share sheet
  });
}

// ---- persistence ---------------------------------------------------------------

// Writes queue here and leave only after a successful save; failures retry on
// the next write or when the page comes back. The count shows in the status line.
const unsaved = new Map(); // record id → snapshot
let flushing = false, flushAgain = false, warnedStorage = false, persistenceAsked = false;
const unsavedCount = () => unsaved.size;

function persist(record) {
  unsaved.set(record.id, { ...record }); // snapshot: a later edit queues a newer one
  flush();
}

let resetGeneration = 0; // a reset stops a flush that is still working through old items

async function flush() {
  if (flushing) return (flushAgain = true);
  flushing = true;
  const generation = resetGeneration;
  if (!persistenceAsked) {
    persistenceAsked = true;
    requestPersistence();
  }
  for (const [id, snap] of [...unsaved]) {
    if (generation !== resetGeneration) break;
    try {
      await saveVisit(snap);
      if (unsaved.get(id) === snap) unsaved.delete(id);
    } catch {}
  }
  flushing = false;
  if (flushAgain) {
    flushAgain = false;
    return flush();
  }
  if (unsavedCount() && !warnedStorage) {
    warnedStorage = true;
    toast(language === 'en' ? 'Your visit has not been saved yet.' : '방문 기록을 아직 저장하지 못했어요.');
  }
  scheduleRefresh();
  if ($('#records').open) renderStats(); // its unsaved warning must not outlive the save
}

const localStamp = (d = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
};

// Storage must never block the app: openings recorded before this resolves are merged in. A failed
// load is retried when the page comes back, and export says when stored records are missing.
let visitsLoaded = false;
function loadStoredVisits() {
  if (walking) return Promise.resolve(); // every virtual visit starts fresh and leaves the real records alone
  const loadedFor = resetGeneration;
  return loadVisits()
    .then((loaded) => {
      if (loadedFor !== resetGeneration) return; // reset while loading: the old records are gone
      const fresh = new Set(state.visits.map((v) => v.id));
      state.visits = [...loaded.filter((v) => !fresh.has(v.id)), ...state.visits];
      visitsLoaded = true;
      renderEntryStamps();
      refresh();
    })
    .catch(() => toast('저장된 기록을 불러오지 못했어요 — 다시 시도할게요. 이 브라우저에서는 저장이 안 될 수 있어요'));
}

// Share sheet on phones (AirDrop, Files, messengers); plain download elsewhere.
function exportVisits() {
  if (!visitsLoaded) {
    loadStoredVisits();
    if (!state.visits.length) return toast('저장된 기록을 아직 못 불러왔어요 — 잠시 뒤 다시 눌러 주세요');
    toast('저장된 이전 기록을 못 불러와서 이번 세션 기록만 내보내요');
  }
  if (!state.visits.length) return toast('내보낼 기록이 없어요');
  const payload = exportPayload(state.area, state.visits);
  const file = new File([JSON.stringify(payload, null, 1)], `gps-test-${state.area.id}-${localStamp()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    return navigator.share({ files: [file], title: file.name }).catch((e) => {
      if (e.name === 'AbortError') return; // user closed the share sheet
      toast('공유하지 못해 파일로 내려받아요');
      download(file);
    });
  }
  download(file);
}

function download(file) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

// [headline, how to fix, one-tap action] when the visitor is nowhere near the layout, else null.
// Nothing opens there: it would be judged against a layout kilometres away.
function farFromLayout(obs) {
  const away = dist(obs.point, [0, 0]);
  if (away <= FAR_FROM_LAYOUT) return null;
  const headline = `${isReal(state.placement) ? state.area.name : '옮긴 배치'}에서 ${(away / 1000).toFixed(1)}km 떨어져 있어요`;
  if (state.mode === 'sim') return [headline, '건물 가까이를 탭하세요'];
  // At the real palace with a park layout still set: offer the way back, not another move.
  if (!isReal(state.placement) && dist(toLocal(realPlacement(), obs.fix), [0, 0]) <= FAR_FROM_LAYOUT) {
    return [headline, `지금 ${state.area.name} 근처예요 — 배치를 실제 위치로 되돌리세요`, { label: `${state.area.name} 실제 위치로 되돌리기`, run: resetPlacement }];
  }
  const fix = isReal(state.placement) ? '동네에서 체험하려면 건물 배치를 내 주변으로 옮기세요' : '여기서 체험하려면 배치를 내 주변으로 다시 옮기세요';
  return [headline, fix, { label: '내 주변으로 건물 배치 옮기기', run: moveLayoutHere }];
}

// One tap from "far from the layout" to a usable layout: open the bar and centre it on the visitor.
function moveLayoutHere() {
  startPlacing();
  placeOnMe();
}

const paragraph = (text) => Object.assign(document.createElement('p'), { textContent: text });
const buildingName = (id) => {
  const building = state.buildings.find((b) => b.id === id);
  return language === 'en' ? building.nameEn : building.name;
};
const photoUrl = (photo) => new URL(`../${photo.file}`, import.meta.url);
const externalLink = (href, textContent) => Object.assign(document.createElement('a'), { href, textContent, target: '_blank', rel: 'noopener' });

// One thing to look at: its title, then a card with the photo (added once the catalog is here) and the text.
function lookItem({ title, text }) {
  const item = document.createElement('section');
  const card = Object.assign(document.createElement('div'), { className: 'look-card' });
  card.append(paragraph(text));
  item.append(Object.assign(document.createElement('h3'), { textContent: title }), card);
  return item;
}

function showLookPhoto(card, photo, alt) {
  card.querySelector('span')?.remove();
  const frame = document.createElement('span');
  const image = Object.assign(new Image(), { alt, loading: 'lazy' }); // not fetched until the guide is opened
  image.addEventListener('error', () => frame.remove(), { once: true }); // the text then takes the whole card
  image.src = photoUrl(photo).href;
  frame.append(image);
  card.prepend(frame);
}

// "Photo: A · licence · cropped", or with several photos what each one shows, one credit per source.
function creditLine(photos) {
  const sources = new Map();
  for (const photo of photos) sources.set(photo.page, { photo, labels: [...(sources.get(photo.page)?.labels ?? []), photo.label] });
  const credits = [...sources.values()].flatMap(({ photo, labels }, i) => [
    i ? ' / ' : '', photos.length > 1 ? `${labels.join(', ')} ` : '',
    externalLink(photo.page, photo.author), ' · ', photo.licenseUrl ? externalLink(photo.licenseUrl, photo.license) : photo.license,
  ]);
  return [`${copy().photo}: `, ...credits, ` · ${copy().cropped}`];
}

// Two forms. With `looks`: one page that only scrolls (photo, what happened here, the things to look at).
// Buildings still waiting for that text: one sentence, one thing to look for, and the rest folded.
function renderGuide(id) {
  // A building whose text is not written yet still opens, and says so.
  const entry = (language === 'en' ? state.englishGuide : state.buildingGuide)[id] ?? { summary: copy().guideSoon, paragraphs: [] };
  const photoContainer = $('#card-photo');
  const figure = document.createElement('figure');
  const credit = $('#card-photo-credit');
  credit.replaceChildren();
  credit.hidden = true;
  photoContainer.replaceChildren(figure);
  const looks = entry.looks ?? [];
  $('#card').toggleAttribute('data-looks', looks.length > 0);
  $('#card-story').hidden = $('#card-looks').hidden = !looks.length;
  $('#card-story').replaceChildren(...(looks.length ? entry.paragraphs.map(paragraph) : []));
  $('#card-looks-list').replaceChildren(...looks.map(lookItem));
  const retryPhoto = () => {
    credit.hidden = !looks.length; // the other photos may still be there
    const retry = Object.assign(document.createElement('button'), {
      className: 'secondary', type: 'button', textContent: copy().retryPhoto,
    });
    retry.addEventListener('click', () => requestPhoto(true));
    figure.replaceChildren(paragraph(copy().noPhoto), retry);
  };
  const showPhoto = (catalog, retry = false) => {
    if (photoContainer.firstElementChild !== figure) return;
    const photo = catalog?.[id];
    if (catalog && !photo) return figure.replaceChildren(paragraph(copy().photoSoon));
    if (!photo) return retryPhoto();
    const image = Object.assign(document.createElement('img'), { alt: buildingName(id) });
    image.addEventListener('error', () => {
      if (photoContainer.firstElementChild !== figure) return;
      retryPhoto();
    }, { once: true });
    const lookPhotos = looks.length ? photo.looks ?? [] : [];
    lookPhotos.forEach((look, i) => showLookPhoto($('#card-looks-list').children[i].querySelector('.look-card'), look, looks[i].alt));
    credit.replaceChildren(...creditLine([{ ...photo, label: buildingName(id) }, ...lookPhotos.map((look, i) => ({ ...look, label: looks[i].title }))]));
    credit.hidden = false;
    const url = photoUrl(photo);
    if (retry) url.searchParams.set('retry', Date.now());
    image.src = url.href;
    figure.replaceChildren(image);
  };
  function requestPhoto(retry = false) {
    if (state.photos?.[id]) return showPhoto(state.photos, retry);
    figure.replaceChildren(paragraph(copy().loadingPhoto));
    loadPhotoCatalog().then((catalog) => showPhoto(catalog, retry));
  }
  requestPhoto();
  $('#card-name').textContent = buildingName(id);
  $('#card-summary').textContent = entry.short ?? entry.summary;
  $('#card-look').hidden = !entry.look;
  $('#card-look-title').textContent = entry.look?.title ?? '';
  $('#card-look-text').textContent = entry.look?.text ?? '';
  $('#card-more').hidden = looks.length > 0 || !entry.paragraphs.length;
  $('#card-more').open = false;
  $('#card-body').replaceChildren(...entry.paragraphs.map(paragraph));
}

function showGuide(id, { expanded = false, addHistory = true, compactGuide = false } = {}) {
  if (storySheet.stage() === 'compact') storySheet.close();
  if (activeGuide !== id) renderGuide(id);
  activeGuide = id;
  if (goal?.id === id) setGoal(null);
  renderNext();
  renderCardStamp();
  guideFrom = here;
  selectedBuilding = id;
  view.select(id);
  rearm();
  if (expanded) {
    guideSheet.expand({ hideGrip: !compactGuide });
    if (addHistory) history.pushState({ guide: id, compactGuide }, '');
  } else {
    guideSheet.compact();
    $('#card-name').focus({ preventScroll: true });
  }
  renderMapSheet(observe());
}

// A guide, like the story, never closes by hand: × (shown only when expanded), Escape and back fold
// it to compact. Another building replaces it; tapping empty map hands the bottom back to the story.
function leaveGuide() {
  if (guideSheet.stage() !== 'expanded') return;
  if (history.state?.guide) {
    returnToCompactGuide = true;
    history.back();
  } else {
    guideSheet.compact();
  }
}

function closeGuide() {
  activeGuide = null;
  selectedBuilding = null;
  view.select(null);
  rearm();
  guideSheet.close();
  refresh();
}

// With nothing else at the bottom of the map (no location prompt, building, guide or notice),
// the palace story rests there. Called by the actions that end there, not by closeGuide:
// closing a guide to select another building passes through an empty bottom for a moment.
function restStory() {
  const idle = !walking && state.palaceStory && !locationEntry && !activeGuide && !selectedBuilding && !state.placing &&
    $('#map-sheet').hidden && storySheet.stage() === 'closed';
  if (idle) storySheet.compact();
}

function showStory({ addHistory = true } = {}) {
  if (!state.palaceStory || storySheet.stage() === 'expanded') return;
  rearm();
  storySheet.expand();
  if (addHistory) history.pushState({ story: true }, '');
}

function leaveStory() {
  if (storySheet.stage() !== 'expanded') return;
  if (history.state?.story) history.back(); // popstate folds it
  else storySheet.compact();
}

function renderStory() {
  const story = state.palaceStory?.[language];
  if (!story) return;
  $('#palace-story-title').textContent = story.title;
  $('#palace-summary').textContent = story.summary;
  $('#palace-body').replaceChildren(...story.paragraphs.map(paragraph));
  storySheet.updateLabels();
}

function updateLanguage() {
  const strings = copy();
  document.documentElement.lang = language;
  document.title = strings.brand;
  for (const el of document.querySelectorAll('[data-copy]')) el.textContent = strings[el.dataset.copy];
  $('#map').setAttribute('aria-label', strings.map);
  $('#language-flag').textContent = strings.languageFlag;
  $('#language-name').textContent = strings.languageName;
  $('#open-settings').setAttribute('aria-label', strings.settings);
  $('#preview-close').setAttribute('aria-label', strings.closeSelection);
  $('#certificate-close').setAttribute('aria-label', strings.close);
  renderStory();
  if (locationEntry) showLocationEntry(locationEntry);
  for (const button of document.querySelectorAll('[data-language]')) {
    button.setAttribute('aria-pressed', String(button.dataset.language === language));
  }
  if (state.area) {
    view.setLanguage(buildingName, strings);
    if (activeGuide) {
      renderGuide(activeGuide);
      renderNext();
      renderCardStamp();
      guideSheet.updateLabels();
    }
    renderMapSheet(observe());
  }
}

// ---- toast and records ------------------------------------------------------

let toastTimer;
function toast(text, ok = false) {
  const el = $('#toast');
  // An open modal dialog sits in the top layer above any z-index: show the toast inside it.
  const host = document.querySelector('dialog[open]:not([data-stage="compact"])') ?? document.body;
  if (el.parentElement !== host) host.append(el);
  el.textContent = text;
  el.className = ok ? 'toast ok' : 'toast';
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2500);
}

const testLabel = ({ mode, realPlacement, blind }) =>
  `${mode === 'gps' ? '현장 GPS' : '시뮬레이션'} · ${realPlacement ? '실제 위치' : '옮긴 배치'}${blind ? ' · 촬영 테스트(이전 방식)' : ''}`;

function renderStats() {
  const byTest = statsByTest(state.visits, state.area.anchor);
  const current = currentTest();
  const line = (text, strong = false) => Object.assign(document.createElement(strong ? 'strong' : 'p'), { textContent: text });
  const here = { mode: state.mode, realPlacement: isReal(state.placement), blind: false };
  const lines = [line(`이번 체험(${testLabel(here)}) — 열린 곳 ${openedKeys().size} / ${state.buildings.length}`, true)];
  // Earlier runs (e.g. the park before the palace, or photo shots from before) stay readable here.
  const others = Object.entries(byTest).filter(([key]) => key !== current);
  if (others.length) lines.push(line('다른 체험', true));
  for (const [, t] of others) {
    const since = new Date(t.firstAt).toLocaleString([], { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    lines.push(line(`${testLabel(t)} (${since}부터) — ${[t.opened.length && `열린 곳 ${t.opened.length}`, t.shots && `촬영 ${t.shots}장`].filter(Boolean).join(' · ')}`));
  }
  if (unsavedCount()) lines.push(line(`⚠︎ 아직 저장되지 않은 항목 ${unsavedCount()}건 — 내보내기로 보관하세요`));
  $('#stats').replaceChildren(...lines);
}

function renderRecords() {
  renderStats();
  const firstOpen = new Map();
  for (const v of currentOpenings()) {
    const id = visitedBuilding(v);
    if (id && !firstOpen.has(id)) firstOpen.set(id, v);
  }
  $('#record-list').replaceChildren(...[...firstOpen].map(([id, entry]) => {
    const li = document.createElement('li');
    const time = new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: `${buildingName(id)} · ${time}` });
    button.addEventListener('click', () => {
      $('#records').close();
      showGuide(id, { expanded: true });
    });
    li.append(button);
    return li;
  }));
}

function enterMap() {
  $('#map').inert = false;
  $('body > .bar').inert = false;
  showLocationEntry('intro');
  view.fit({ bottom: $('#location-entry').offsetHeight });
  setMode(preview || walking ? 'sim' : 'map');
  renderEntryStamps(); // the stamps kept from an earlier visit belong to this mode
  $('#start-note').hidden = true;
}

function bindControls() {
  // The focus ring is only for someone moving with the Tab key (style.css).
  const keyboard = (on) => document.documentElement.toggleAttribute('data-keyboard', on);
  document.addEventListener('keydown', (event) => event.key === 'Tab' && keyboard(true), true);
  document.addEventListener('pointerdown', () => keyboard(false), true);
  const picker = $('#language');
  $('body > .bar .language-slot').append(picker);
  picker.hidden = false;
  $('#open-settings').hidden = !preview;
  for (const button of picker.querySelectorAll('[data-language]')) {
    button.addEventListener('click', () => {
      language = button.dataset.language;
      saveSetting('language', language);
      updateLanguage();
      picker.open = false;
      picker.querySelector('summary').focus();
    });
  }
  document.addEventListener('click', (event) => {
    if (!picker.contains(event.target)) picker.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && picker.open) {
      picker.open = false;
      picker.querySelector('summary').focus();
    }
  });
  $('#location-entry-action').addEventListener('click', () => {
    if ((preview || walking) && locationEntry === 'intro') leaveLocationEntry(); // simulation: the map tap is the position
    else requestLocation();
  });
  $('#location-entry-map-only').addEventListener('click', () => {
    setMode(preview ? 'sim' : 'map');
    leaveLocationEntry();
  });
  $('#preview-action').addEventListener('click', () => previewAction?.());
  $('#preview-close').addEventListener('click', closeBuildingPreview);
  $('#map-sheet').addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || $('#preview-close').hidden) return;
    event.preventDefault();
    closeBuildingPreview(event);
  });
  new ResizeObserver(() => {
    document.body.style.setProperty('--sheet-height', `${$('#map-sheet').offsetHeight}px`);
  }).observe($('#map-sheet'));
  new ResizeObserver(() => {
    document.body.style.setProperty('--entry-height', `${$('#location-entry').offsetHeight}px`);
  }).observe($('#location-entry'));
  window.addEventListener('popstate', (event) => {
    if (storySheet.stage() === 'expanded' && !event.state?.story) storySheet.compact();
    if (returnToCompactGuide && activeGuide && !event.state?.guide) {
      returnToCompactGuide = false;
      guideSheet.compact();
    } else if (event.state?.guide && !$('#map').inert && (hasGuide(event.state.guide) || openedKeys().has(event.state.guide))) {
      showGuide(event.state.guide, { expanded: true, addHistory: false, compactGuide: event.state.compactGuide });
    } else if (activeGuide && guideSheet.stage() === 'expanded') {
      guideSheet.compact();
    }
    if (event.state?.story && !$('#map').inert) showStory({ addHistory: false });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) rearm();
    if (document.hidden && state.gps.fix) {
      // The visitor may walk while the screen is off; never judge with the pre-lock position.
      state.gps.staleBefore = state.gps.lastAt;
      state.gps.fix = null;
    }
    if (!document.hidden && state.mode === 'gps') restartQuietGps(); // a denied (dead) watch waits for ◎
    if (!document.hidden && unsavedCount()) flush(); // iOS may have dropped the storage connection
    if (!document.hidden && !visitsLoaded) loadStoredVisits();
  });
  $('#open-settings').addEventListener('click', () => {
    if (activeGuide) closeGuide();
    stopPlacing();
    $('#settings').showModal();
  });
  for (const button of document.querySelectorAll('#open-support, [data-open-support]')) {
    button.addEventListener('click', () => $('#support').showModal());
  }
  // Both links leave for another site, so any tap closes the dialog: either link or the backdrop.
  $('#support').addEventListener('click', (event) => {
    if (event.target === event.currentTarget || event.target.closest('#support a')) event.currentTarget.close();
  });
  $('#stamps-done-open').addEventListener('click', showCertificate);
  $('#stamps-done-close').addEventListener('click', () => $('#stamps-done').close());
  $('#certificate-close').addEventListener('click', () => $('#certificate').close());
  $('#certificate-send').addEventListener('click', sendCertificate);
  $('#progress').addEventListener('click', () => {
    $('#settings').close();
    renderRecords();
    $('#records').showModal();
  });
  for (const radio of document.querySelectorAll('input[name="mode"]')) {
    radio.addEventListener('change', (e) => setMode(e.target.value));
  }
  $('#accuracy').addEventListener('input', (e) => {
    state.sim.accuracy = Number(e.target.value);
    $('#accuracy-out').textContent = e.target.value;
    refresh();
  });
  $('#place-start').addEventListener('click', startPlacing);
  $('#place-done').addEventListener('click', stopPlacing);
  $('#place-here').addEventListener('click', placeOnMe);
  // Dragging the slider redraws at most once per frame and saves when released.
  let rotateFrame = 0;
  $('#rotation').addEventListener('input', (e) => {
    state.placement = { ...state.placement, rotationDeg: Number(e.target.value) };
    $('#rotation-out').textContent = e.target.value;
    rotateFrame ||= requestAnimationFrame(() => {
      rotateFrame = 0;
      setPlacement(state.placement, { save: false });
    });
  });
  $('#rotation').addEventListener('change', () => saveSetting(placementKey(), state.placement));
  $('#place-reset').addEventListener('click', resetPlacement);
  $('#export').addEventListener('click', exportVisits);
  $('#reset').addEventListener('click', () => {
    if (!confirm('열린 곳과 기록을 모두 지울까요? 내보내지 않은 기록은 되돌릴 수 없어요.')) return;
    state.visits = [];
    resetGeneration++;
    unsaved.clear();
    clearAll().catch(() => toast('저장된 기록을 지우지 못했어요'));
    rearm();
    refresh();
  });
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

let photoCatalogRequest;
function loadPhotoCatalog() {
  // Keep the last successful list. A network error must not suppress photos for the visit.
  photoCatalogRequest ??= fetchJson('data/building-photos.json')
    .then((catalog) => (state.photos = catalog))
    .catch(() => null)
    .finally(() => { photoCatalogRequest = null; });
  return photoCatalogRequest;
}

async function start() {
  bindControls();
  updateLanguage();
  if (history.state?.guide || history.state?.story) history.replaceState(null, '');
  let area, mapArt, buildingGuide, englishGuide, palaceStory;
  try {
    [area, mapArt, buildingGuide, englishGuide, palaceStory] = await Promise.all([
      fetchJson('data/gyeongbokgung.json'),
      fetchJson('data/gyeongbokgung-art.json'),
      fetchJson('data/building-guide.json'),
      fetchJson('data/building-guide-en.json'),
      fetchJson('data/palace-story.json'),
      loadPhotoCatalog(),
    ]);
  } catch {
    $('#start-note').textContent = copy().loadError;
    $('#start-note').dataset.error = 'true'; // the slow-start watchdog keeps this specific message
    return;
  }
  state.area = area;
  state.mapArt = mapArt;
  state.areaHash = hashText(JSON.stringify(area.buildings));
  state.buildings = withZones(area.buildings);
  state.regions = buildRegions(area.buildings, area.boundary, undefined, area.aprons);
  state.buildingGuide = buildingGuide;
  state.englishGuide = englishGuide;
  state.palaceStory = palaceStory;
  loadStoredVisits();
  const saved = loadSetting(placementKey(), null);
  setPlacement(!walking && validPlacement(saved) ? saved : realPlacement());
  if (walking) state.sim.point = START;
  updateLanguage(); // again, now that the guides and the palace story have loaded
  renderWalk();
  enterMap();
}

// Any start-up failure (e.g. a cached old page mixed with new code right after a deploy)
// leaves a visible recovery message.
start().catch((e) => {
  console.error(e);
  // Most often a mix of new and stale cached files right after a deploy: refetch and reload once
  // (index.html's gpsTestSelfHeal). If that already happened, show the error instead.
  if (window.gpsTestSelfHeal?.()) return;
  $('#start-note').textContent = copy().loadError;
  $('#start-note').dataset.error = 'true'; // the slow-start watchdog keeps this specific message
});
