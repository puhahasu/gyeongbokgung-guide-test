// The virtual visit (?walk=1): the buildings whose guides are being worked on now, in walking order. Each is a
// button away, so an arrival can be tried again and again without being at the palace. A scene sets where the
// visitor stands, what they have already opened and which guide is up; from there the app's own rules take over,
// including the 3 s wait before a guide opens. Any building tapped on the map can also be visited.
// Points are metres (x east, y north). Scenes already checked are taken out: the last seven are in git, 2026-12-28.

export const START = [-7, -525]; // behind the start screen: the square before the palace, where nothing opens

export const SCENES = [
  { title: '광화문으로 다가가요', to: 'gwanghwamun', path: [[-7, -500], [-7, -445]], seconds: 3 },
  { title: '광화문을 지나 흥례문으로 가요', to: 'heungnyemun', path: [[-7, -445], [-7, -426], [0, -340]], seconds: 3, opened: ['gwanghwamun'], guide: 'gwanghwamun' },
  { title: '근정전 뒤 사정전으로 가요', to: 'sajeongjeon', path: [[35, -140], [9, -114], [9, -95]], seconds: 3, opened: ['geunjeongmun', 'geunjeongjeon'], guide: 'geunjeongjeon' },
  { title: '사정전을 나와 경회루로 가요', to: 'gyeonghoeru', path: [[-28, -96], [-42, -72], [-85, -68]], seconds: 3, opened: ['sajeongjeon'], guide: 'sajeongjeon' },
];

const between = ([ax, ay], [bx, by]) => Math.hypot(bx - ax, by - ay);

// The point a share (0 to 1) of the way along the path.
export function pointAlong(path, share) {
  const lengths = path.slice(1).map((point, i) => between(path[i], point));
  let left = Math.max(0, share) * lengths.reduce((sum, length) => sum + length, 0);
  for (const [i, length] of lengths.entries()) {
    if (left < length) return path[i].map((v, axis) => v + (path[i + 1][axis] - v) * (left / length));
    left -= length;
  }
  return [...path.at(-1)];
}
