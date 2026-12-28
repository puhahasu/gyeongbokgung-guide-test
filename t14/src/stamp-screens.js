// What a visitor sees of the stamps: the row of six, the moment one lands, and the certificate picture.
import { STAMPS, stampArt } from './stamps.js';

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const LAND_MS = 320; // the stamp comes down
const HOLD_MS = 1200; // and stays, big, in the middle of the screen
const SETTLE_MS = 420; // then shrinks onto the building's photo
const TILT = 'rotate(-6deg)';

async function loadImage(src) {
  const image = Object.assign(new Image(), { src });
  await image.decode();
  return image;
}

// Fetched ahead, so a stamp comes down at once even where the signal is weak.
export const preloadStamps = () => STAMPS.forEach((id) => { new Image().src = stampArt(id); });

// One place for every building: its stamp once visited, until then a dashed circle. The circle holds the building's
// name, not a faded stamp, because the artwork itself says the visit is complete.
export function stampSlots(visited, name) {
  return STAMPS.map((id) => {
    const slot = document.createElement('li');
    if (visited.has(id)) slot.append(Object.assign(new Image(), { src: stampArt(id), alt: name(id), className: 'stamp' }));
    else slot.append(Object.assign(document.createElement('span'), { textContent: name(id), className: 'stamp-slot' }));
    return slot;
  });
}

// The stamp comes down large in the middle of the screen, stays a moment, then settles where `landing()` is
// (an element, or null to just fade). A tap cuts the wait short. False when the picture could not be shown.
export async function playStamp(layer, id, label, landing) {
  const image = layer.querySelector('img');
  image.src = stampArt(id);
  image.alt = label;
  const ready = await Promise.race([image.decode().then(() => true, () => false), wait(2500)]);
  if (!ready) return false;
  layer.hidden = false;
  const tapped = new Promise((done) => layer.addEventListener('click', done, { once: true }));
  if (!calm()) {
    image.animate([
      { transform: `${TILT} scale(1.9)`, opacity: 0 },
      { transform: `${TILT} scale(.95)`, opacity: 1, offset: 0.72 },
      { transform: `${TILT} scale(1)`, opacity: 1 },
    ], { duration: LAND_MS, easing: 'ease-in' });
  }
  await Promise.race([wait(LAND_MS + HOLD_MS), tapped]);
  const spot = landing()?.getBoundingClientRect();
  if (!calm()) {
    const from = image.getBoundingClientRect();
    const middle = (box) => [box.left + box.width / 2, box.top + box.height / 2];
    const timing = { duration: SETTLE_MS, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' };
    const [x, y] = spot ? middle(spot).map((v, axis) => v - middle(from)[axis]) : [0, 0];
    const running = [
      image.animate(spot ? { transform: `translate(${x}px, ${y}px) ${TILT} scale(${spot.width / from.width})` } : { opacity: 0 }, timing),
      layer.animate({ backgroundColor: 'transparent' }, timing),
    ];
    await Promise.race([Promise.all(running.map((animation) => animation.finished)), wait(SETTLE_MS + 200)]);
    layer.hidden = true;
    running.forEach((animation) => animation.cancel());
  }
  layer.hidden = true;
  return true;
}

// ---- the certificate: one picture, shown as it is saved and sent ----------------------------

const PAPER = [331, 637]; // drawn in the size it has on a phone, then scaled up for saving
const SCALE = 1080 / PAPER[0];
const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

// `title` is a picture's name for a title kept as artwork, or text of one line or two.
export async function drawCertificate({ title, titleArt, name, date, from }) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1080, height: Math.round(PAPER[1] * SCALE) });
  const pen = canvas.getContext('2d');
  pen.scale(SCALE, SCALE);
  pen.imageSmoothingQuality = 'high';
  const [width, height] = PAPER;
  const middle = width / 2;
  pen.fillStyle = '#fbf6ea';
  pen.fillRect(0, 0, width, height);
  for (const [inset, color, line] of [[11.7, '#b79a63', 1.5], [16.5, '#d9c79d', 1]]) {
    pen.strokeStyle = color;
    pen.lineWidth = line;
    pen.strokeRect(inset, inset, width - 2 * inset, height - 2 * inset);
  }
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = '#17283a';
  const drawnTitle = titleArt && await loadImage(stampArt(titleArt)).catch(() => null);
  if (drawnTitle) {
    pen.drawImage(drawnTitle, middle - 138, 32, 276, 276 * drawnTitle.naturalHeight / drawnTitle.naturalWidth);
  } else {
    const lines = title.split('\n');
    const size = lines.length > 1 ? 19 : 25;
    pen.font = `700 ${size}px ${FONT}`;
    lines.forEach((text, i) => pen.fillText(text, middle, 53 + (i - (lines.length - 1) / 2) * size * 1.3));
  }
  const stamps = await Promise.all(STAMPS.map((id) => loadImage(stampArt(id))));
  stamps.forEach((stamp, i) => {
    const x = middle + (i % 2 ? 70 : -70);
    const y = 148 + Math.floor(i / 2) * 157;
    pen.save();
    pen.beginPath();
    pen.arc(x, y, 58, 0, 2 * Math.PI);
    pen.clip();
    pen.drawImage(stamp, x - 58, y - 58, 116, 116);
    pen.restore();
    pen.font = `700 15px ${FONT}`;
    pen.fillText(name(STAMPS[i]), x, y + 76);
  });
  pen.fillStyle = '#6d6654';
  pen.font = `400 13px ${FONT}`;
  pen.fillText(date, middle, 577);
  pen.fillText(from, middle, 598);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('no picture'))), 'image/png'));
}
