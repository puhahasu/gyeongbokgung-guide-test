// The map's camera: straight down with north up, so the drawn ground, position and front-view
// illustrations share Leaflet's zoom and pan. `turn` rotates the ground (degrees added to every
// bearing): 0 is north-up; turnFor(heading) is heading-up.
import { rotate } from './geo.js';

// [east, north] metres (true north) → [lat, lng] in Leaflet's simple CRS.
export function toView(point, turn = 0) {
  const [x, y] = rotate(point, turn);
  return [y, x];
}

export const fromView = ({ lat, lng }, turn = 0) => rotate([lng, lat], -turn);

// Screen direction (degrees clockwise from up) of a true bearing under a turn.
export const screenBearing = (bearing, turn) => bearing + turn;

export const turnFor = (heading) => -heading;
