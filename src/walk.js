// The virtual visit (?walk=1): one full cycle of the guide without being at the palace. A simulated visitor
// walks a short path to one building; judging, the wait and the guide are the app's own, nothing is faked.

export const WALK = {
  building: 'gwanghwamun',
  path: [[-7, -525], [-7, -462]], // from the square, onto the terrace in front of the gate (metres, x east, y north)
  speed: 9, // m/s: a brisk stand-in for walking, so the sixty metres take about seven seconds
};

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
