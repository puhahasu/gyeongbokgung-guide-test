// The next place to suggest: the palace's must-see three, in the order they are met coming in by the main gate.
// `way` leads there from the stop before it (metres, x east, y north) and `minutes` is that walk, an estimate
// from the map (about 60 m a minute) that nobody has walked yet.

// Off since 2026-12-26: a guide no longer names the next place, so the building the visitor is at stays the only subject.
// True brings the line at the foot of the guides and the drawn way back.
export const OFFER_NEXT = false;

const MUST_SEE = ['gwanghwamun', 'geunjeongjeon', 'gyeonghoeru'];
export const STOPS = [
  { id: 'gwanghwamun', way: [[-7, -426]], minutes: 0 },
  { id: 'heungnyemun', way: [[0, -312]], minutes: 2 },
  { id: 'geunjeongmun', way: [[4, -226]], minutes: 1 },
  { id: 'geunjeongjeon', way: [[8, -165]], minutes: 1 },
  { id: 'sajeongjeon', way: [[36, -150], [36, -104], [10, -98]], minutes: 2 },
  { id: 'gyeonghoeru', way: [[-34, -98], [-46, -50]], minutes: 2 },
];

// { id, minutes, way } of the nearest must-see place further in than `from` that is not in `seen`; null when
// there is none left; undefined for a building off this route. Never one behind: everyone comes in by the gate.
export function nextStop(from, seen = new Set()) {
  const start = STOPS.findIndex((stop) => stop.id === from);
  if (start < 0) return undefined;
  const end = STOPS.findIndex(({ id }, i) => i > start && MUST_SEE.includes(id) && !seen.has(id));
  if (end < 0) return null;
  const legs = STOPS.slice(start + 1, end + 1);
  return {
    id: STOPS[end].id,
    minutes: legs.reduce((sum, leg) => sum + leg.minutes, 0),
    way: [STOPS[start].way.at(-1), ...legs.flatMap((leg) => leg.way)],
  };
}
