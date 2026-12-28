// The virtual visit (?walk=1): scenes of one real stretch, 근정문 → 근정전 → 사정전, and one that
// starts at 광화문, from where any building tapped on the map can be visited. Each is a button away, so a moment of
// the visit can be tried again and again without being at the palace. A scene sets where the visitor stands,
// what they have already opened and which guide is up; from there the app's own rules take over, including
// the 3 s wait before a guide opens. Only `arrive` skips that wait, to show an arrival at once.

export const START = [-7, -525]; // behind the start screen: the square before the palace, where nothing opens
const PALACE_GATE = [-7, -445]; // on the terrace before 광화문
const OUTSIDE = [4, -288]; // just past 흥례문, where 근정문 becomes the nearest (metres, x east, y north)
const GATE = [4, -255]; // the yard before 근정문
const THROUGH = [4, -226]; // under the gate
const YARD = [8, -182]; // the yard before 근정전
const BESIDE = [35, -140]; // east of 근정전, on the way round it
const BEHIND = [9, -114]; // behind 근정전, before the gate to 사정전
const OFFICE = [9, -95]; // the yard before 사정전

export const SCENES = [
  { title: '근정문으로 다가가요', path: [OUTSIDE, GATE], seconds: 3 },
  { title: '근정문에 도착했어요', path: [GATE], arrive: true },
  { title: '문을 지나 근정전으로 가요', path: [GATE, THROUGH, YARD], seconds: 2.5, opened: ['geunjeongmun'], guide: 'geunjeongmun' },
  { title: '근정전에 도착했어요', path: [YARD], arrive: true, opened: ['geunjeongmun'] },
  // The visitor walks on while the full text covers the map: they are at 근정전 when they close it.
  { title: '근정문을 읽다가 근정전에 왔어요', path: [GATE, YARD], seconds: 0, opened: ['geunjeongmun'], guide: 'geunjeongmun', reading: true },
  { title: '지도에서 건물을 눌러 옮겨 다녀요', path: [PALACE_GATE], arrive: true },
  { title: '근정전 뒤 사정전으로 가요', path: [BESIDE, BEHIND, OFFICE], seconds: 3, opened: ['geunjeongmun', 'geunjeongjeon'], guide: 'geunjeongjeon' },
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
