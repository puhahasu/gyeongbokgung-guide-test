// The six buildings that give a stamp, in walking order. A stamp is not kept as a record of its own: having been
// there (an opening record, see openBuilding in app.js) is the stamp. Reading a guide from afar leaves no record.

export const STAMPS = ['gwanghwamun', 'heungnyemun', 'geunjeongmun', 'geunjeongjeon', 'sajeongjeon', 'gyeonghoeru'];

// "Geunjeongjeon Hall" is too long for the map and the certificate; the guide itself keeps the full name.
export const shortName = (name) => name.replace(/ (Hall|Gate|Pavilion|Kitchen)$/, '');

export const stampArt = (name) => new URL(`../assets/stamps/${name}.webp`, import.meta.url).href;

export const allStamped = (visited) => STAMPS.every((id) => visited.has(id));

// When the last of the six was first reached, for the certificate; null while one is missing.
export function completedAt(openings) {
  const first = STAMPS.map((id) => openings.filter((v) => v.buildingId === id).map((v) => v.at).sort()[0]);
  return first.every(Boolean) ? new Date(first.sort().at(-1)) : null;
}
