// A mockup, separate from the app: nothing here reads a position. #guide/<id> shows a place, #map/<id> the way to it.
import { DATA } from './data.js';

const TEXT = {
  ko: {
    brand: '경복궁 쉬운 안내', credits: '사진', edited: '일부는 잘라서 썼어요.', more: '더 읽기', next: '다음 장소', open: '안내 보기',
    startTitle: '한 시간이면, 이 세 곳은 꼭 보세요', startBody: '입구인 광화문부터 차례로 알려드릴게요. 세 곳을 잇는 길은 걸어서 약\u00a010분이에요.',
    startWay: '흥례문, 근정문, 사정전은 가는 길에 만나요.', start: '둘러보기 시작',
    walk: (n) => `걸어서 약\u00a0${n}분`, endBar: '세 곳을 모두 보셨어요', endGo: '지도 보기',
    endTitle: '꼭 볼 세 곳을 모두 보셨어요', endBody: '남은 시간은 지도를 보며 편하게 둘러보세요.', again: '처음으로',
  },
  en: {
    brand: 'Gyeongbokgung Easy Guide', credits: 'Photos', edited: 'Some are cropped.', more: 'Read more', next: 'Next', open: 'See guide',
    startTitle: 'Got an hour? Don’t miss these three', startBody: 'We’ll guide you from the main gate, one place at a time. The walk linking all three takes about 10 minutes.',
    startWay: 'You’ll pass Heungnyemun, Geunjeongmun and Sajeongjeon on the way.', start: 'Start exploring',
    walk: (n) => `About ${n} min walk`, endBar: 'You’ve seen all three', endGo: 'See the map',
    endTitle: 'You’ve seen all three', endBody: 'Enjoy the rest of the palace at your own pace.', again: 'Back to the start',
  },
};
const NAMES = {
  gwanghwamun: ['광화문', 'Gwanghwamun'], heungnyemun: ['흥례문', 'Heungnyemun'], geunjeongmun: ['근정문', 'Geunjeongmun'],
  geunjeongjeon: ['근정전', 'Geunjeongjeon'], sajeongjeon: ['사정전', 'Sajeongjeon'], gyeonghoeru: ['경회루', 'Gyeonghoeru'],
};
// The order people meet them in, coming in by the main gate. Facts are the app's own guide texts. `way` is in metres
// (x east, y north) and `walk` its minutes: an estimate from the map. `rings` mark the spot on the photo: only
// 근정전 has them, because how to point things out is still open (issue 20).
const PLACES = [
  {
    id: 'gwanghwamun', pin: [-7, -412], way: [[-7, -478], [-7, -426]],
    why: ['경복궁의 정문이에요. 2010년에 원래 자리로 돌아왔습니다.', 'The main gate of the palace. It returned to its original spot in 2010.'],
    lookTitle: ['둥근 통로 세 개를 찾아보세요', 'Find the three arched passages'],
    look: ['가운데로는 왕이, 양옆으로는 신하들이 드나들었어요.', 'The king used the middle one, and his officials the ones on either side.'],
  },
  {
    id: 'geunjeongjeon', pin: [8, -140], walk: 4, way: [[-7, -426], [0, -312], [4, -226], [8, -165]], rings: true,
    why: ['왕이 즉위하고 나라의 큰 의식을 치르던, 경복궁의 중심 건물이에요.', 'The main throne hall, where kings were enthroned and major state ceremonies took place.'],
    lookTitle: ['마당의 작은 돌기둥을 찾아보세요', 'Find the small stone markers'],
    look: ['돌마다 벼슬의 등급이 새겨져 있어요. 큰 의식 때 신하들은 이 마당에서 왕에게 예를 올렸습니다.', 'Each one is carved with a court rank. At major ceremonies, officials paid their respects to the king in this courtyard.'],
  },
  {
    id: 'gyeonghoeru', pin: [-82, -8], walk: 4, way: [[8, -165], [36, -150], [36, -104], [10, -98], [-34, -98], [-46, -50]],
    why: ['왕이 외국 사신을 대접하고 신하들과 잔치를 열던 연못 위의 누각이에요.', 'A pavilion on a pond where the king entertained foreign envoys and held banquets.'],
    lookTitle: ['누각을 받친 돌기둥을 보세요', 'Look at the stone pillars'],
    look: ['모두 48개예요. 바깥쪽은 네모나고, 안쪽은 둥글어요.', 'There are 48 in all: square ones on the outside, round ones inside.'],
  },
];

const $ = (s) => document.querySelector(s);
let lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'ko';
const say = (pair) => pair[lang === 'en' ? 1 : 0];

function el(tag, className, props = {}) {
  return Object.assign(document.createElement(tag), { className }, props);
}

function link(href, textContent) {
  return el('a', '', { href, textContent, target: '_blank', rel: 'noopener' });
}

// Lays the watercolour ground and the hall drawings out in `box`: north to south between the two given
// points, with `pad` pixels kept free above and below for the pins and names on them.
function drawMap(box, { x, width, north, south, pad, colored = [] }) {
  const { clientWidth: w, clientHeight: h } = box;
  const k = Math.min(w / width, (h - pad[0] - pad[1]) / (north - south));
  const middle = (pad[0] + h - pad[1]) / 2;
  const at = ([px, py]) => [w / 2 + (px - x) * k, middle - (py - (north + south) / 2) * k];
  const put = (node, [l, b, r, t]) => {
    const [left, top] = at([l, t]);
    Object.assign(node.style, { left: `${left}px`, top: `${top}px`, width: `${(r - l) * k}px`, height: `${(t - b) * k}px` });
    return node;
  };
  const image = (name, bounds) => put(el('img', '', { src: `img/${name}.webp`, alt: '' }), bounds);
  box.replaceChildren(image('ground', DATA.ground), put(el('div', 'terrace'), DATA.terrace));
  for (const [id, bounds] of Object.entries(DATA.halls)) {
    const painted = colored.includes(id) || ['cheonchujeon', 'manchunjeon'].includes(id);
    box.append(image(`${id}-${painted ? 'color' : 'sketch'}`, bounds));
  }
  const credit = link('https://www.openstreetmap.org/copyright', '© OpenStreetMap');
  credit.className = 'credit';
  box.append(credit);
  return at;
}

function overlay(box, markup) {
  box.insertAdjacentHTML('beforeend', `<svg aria-hidden="true">${markup}</svg>`);
}

function label(box, at, id, point, side) {
  const node = el('span', side ? 'name side' : 'name', { textContent: say(NAMES[id]) });
  let [left, top] = at(point);
  if (id === 'sajeongjeon') left = Math.max(left, at([8, 0])[0] + 34); // clear of the 근정전 photo on a small map
  Object.assign(node.style, { left: `${left}px`, top: `${top}px` });
  box.append(node);
}

// `next` is the place being walked to: 0 at the start, PLACES.length once all are seen.
function drawPalace(next, whole) {
  const box = $('#map');
  const seen = PLACES.slice(0, next).map((p) => p.id);
  const at = drawMap(box, { x: -28, width: 250, north: -8, south: -412, pad: [50, 70], colored: seen });
  const line = (way, look) => `<polyline points="${way.map((p) => at(p).join()).join(' ')}" fill="none" stroke-linejoin="round" stroke-linecap="round" ${look}/>`;
  const now = whole ? PLACES.flatMap((p) => p.way) : PLACES[next]?.way;
  if (now) overlay(box, line(now, 'stroke="#fff" stroke-width="7"') + line(now, 'stroke="#1657c6" stroke-width="3.5" stroke-dasharray="1 7.5"'));
  label(box, at, 'heungnyemun', [17, -312], true);
  label(box, at, 'geunjeongmun', [19, -226], true);
  label(box, at, 'sajeongjeon', [28, -78], true);
  PLACES.forEach((place, i) => {
    const pin = el('a', `pin${i < next ? ' seen' : ''}${i === next && !whole ? ' next' : ''}`, { href: `#guide/${place.id}` });
    pin.append(el('img', '', { src: `img/${place.id}.jpg`, alt: '' }), el('span', '', { textContent: say(NAMES[place.id]) }));
    const [left, top] = at(place.pin);
    Object.assign(pin.style, { left: `${left}px`, top: `${top}px` });
    box.append(pin);
  });
}

function showMap(id) {
  const t = TEXT[lang], next = id === 'end' ? PLACES.length : PLACES.findIndex((p) => p.id === id);
  const start = next < 0, place = PLACES[next];
  $('#card-label').hidden = !place;
  $('#card-label').textContent = place ? `${t.next} · ${t.walk(place.walk)}` : '';
  $('#card-title').textContent = place ? say(NAMES[place.id]) : start ? t.startTitle : t.endTitle;
  $('#card-body').textContent = place ? say(place.why) : start ? t.startBody : t.endBody;
  $('#card-way').hidden = !start;
  $('#card-way').textContent = t.startWay;
  $('#card-go').textContent = place ? t.open : start ? t.start : t.again;
  $('#card-go').href = place ? `#guide/${place.id}` : start ? `#guide/${PLACES[0].id}` : '#';
  drawPalace(Math.max(next, 0), start);
}

function showGuide(id) {
  const t = TEXT[lang], i = PLACES.findIndex((p) => p.id === id), place = PLACES[i], next = PLACES[i + 1];
  $('#photo').src = `img/${id}.jpg`;
  $('#guide').dataset.place = id;
  for (const ring of document.querySelectorAll('.ring')) ring.hidden = !place.rings;
  $('#name').textContent = say(NAMES[id]);
  $('#why').textContent = say(place.why);
  $('#look-title').textContent = say(place.lookTitle);
  $('#look-body').textContent = say(place.look);
  $('#more').replaceChildren(...DATA.more[lang][id].map((textContent) => el('p', '', { textContent })));
  // The next place is there from the moment the guide opens, whatever the reader does with the text above it.
  $('#next').href = `#map/${next ? next.id : 'end'}`;
  $('#next img').hidden = !next;
  if (next) $('#next img').src = `img/${next.id}.jpg`;
  $('#next small').textContent = next ? `${t.next} · ${t.walk(next.walk)}` : t.endBar;
  $('#next b').textContent = next ? say(NAMES[next.id]) : t.endGo;
}

let shown;
function render() {
  const [, view, id] = /^#(guide|map)\/(\w+)$/.exec(location.hash) ?? [];
  const guide = view === 'guide' && PLACES.some((p) => p.id === id);
  document.documentElement.lang = lang;
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = TEXT[lang][node.dataset.t];
  for (const button of document.querySelectorAll('[data-lang]')) button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  const credits = PLACES.flatMap(({ id: at }, i) => {
    const p = DATA.photos[at];
    return [i ? ', ' : '', `${say(NAMES[at])} `, link(p.page, p.author), ' (', link(p.licenseUrl, p.license), ')'];
  });
  $('#credits').replaceChildren(`${TEXT[lang].credits}: `, ...credits, `. ${TEXT[lang].edited}`);
  $('#palace').hidden = guide;
  $('#guide').hidden = !guide;
  if (guide) showGuide(id);
  else showMap(id);
  if (shown !== location.hash) {
    $('#text').scrollTop = 0;
    $('details').open = false;
  }
  shown = location.hash;
}

for (const button of document.querySelectorAll('[data-lang]')) button.addEventListener('click', () => { lang = button.dataset.lang; render(); });
addEventListener('hashchange', render);
new ResizeObserver(() => $('#palace').hidden || render()).observe($('#map'));
for (const { id } of PLACES) new Image().src = `img/${id}.jpg`;
render();
