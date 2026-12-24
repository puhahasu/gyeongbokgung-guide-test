// The virtual visit (?walk=1): the guide's full cycle without being at the palace. A simulated visitor walks
// from stop to stop; position judging, the wait and the guide are the app's own. Only the stop being walked
// to may open, so buildings passed on the way (흥례문, 근정문) stay quiet while two places are being tested.

// Paths in metres (x east, y north), each starting where the one before ended. speed in m/s: faster than
// real walking, so the legs take about 7 and 14 seconds.
export const WALK = [
  { building: 'gwanghwamun', speed: 9, path: [[-7, -525], [-7, -462]] }, // the square → the terrace before the gate
  { building: 'geunjeongjeon', speed: 20, path: [[-7, -462], [-7, -426], [0, -312], [4, -226], [8, -182]] }, // through the gates → the yard
];

const between = ([ax, ay], [bx, by]) => Math.hypot(bx - ax, by - ay);

export function pathLength(path) {
  return path.slice(1).reduce((sum, point, i) => sum + between(path[i], point), 0);
}

// The point `distance` metres along the path; before the start or past the end it stays at that end.
export function pointAlong(path, distance) {
  let left = Math.max(0, distance);
  for (let i = 1; i < path.length; i++) {
    const [from, to] = [path[i - 1], path[i]];
    const length = between(from, to);
    if (left <= length && length > 0) return from.map((v, axis) => v + (to[axis] - v) * (left / length));
    left -= length;
  }
  return [...path.at(-1)];
}
