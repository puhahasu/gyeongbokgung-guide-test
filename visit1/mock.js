// A three-screen mockup, separate from the app: nothing here reads a position or a camera.
import { DATA } from './data.js';

const TEXT = {
  ko: {
    brand: '경복궁 쉬운 안내', tab1: '1 시작', tab2: '2 사진 자리', tab3: '3 찍은 뒤', sample: '예시 사진',
    s1Title: '한 시간이면, 이 세 곳은 꼭 보세요', s1Body: '순서는 마음 가는 대로 고르세요. 세 곳을 잇는 길은 걸어서 약\u00a010분이에요.',
    s1Way: '흥례문, 근정문, 사정전은 가는 길에 만나요.', s1Go: '둘러보기 시작', placeGo: '여기로 갈래요', placeBack: '세 곳 다시 보기',
    s2Title: '여기서 찍으면 근정전이 다 나와요', s2Body: '건물 정면에 서서 휴대폰을 세로로 들어 보세요.', here: '사진 자리',
    s2Tip: '서로 찍어줄 때는 찍는 사람은 여기 그대로, 찍히는 사람만 몇 걸음 앞으로 가세요.', s2Go: '사진 찍었어요',
    hall: '근정전', s3Why: '왕이 즉위하고 나라의 큰 의식을 치르던, 경복궁의 중심 건물이에요.',
    s3LookTitle: '마당의 작은 돌기둥을 찾아보세요', s3Look: '돌마다 벼슬의 등급이 새겨져 있어요. 큰 의식 때 신하들은 이 마당에서 왕에게 예를 올렸습니다.',
    more: '더 읽기', nextTitle: '다음은 경회루 어떠세요?', nextBody: '왕이 잔치를 열던 연못 위 누각이에요. 걸어서 약\u00a04분.', others: '지도에서 다른 곳 고르기',
    credits: '사진', edited: '일부는 잘라서 썼어요.', only: '시안에서는 근정전만 다음 화면으로 이어져요.',
  },
  en: {
    brand: 'Gyeongbokgung Easy Guide', tab1: '1 Start', tab2: '2 Photo spot', tab3: '3 After', sample: 'Sample',
    s1Title: 'Got an hour? Don’t miss these three', s1Body: 'See them in any order you like. The walk linking all three takes about 10 minutes.',
    s1Way: 'You’ll pass Heungnyemun, Geunjeongmun and Sajeongjeon on the way.', s1Go: 'Start exploring', placeGo: 'Take me here', placeBack: 'Back to all three',
    s2Title: 'Stand here to fit the whole hall in', s2Body: 'Face the front of the hall and hold your phone upright.', here: 'Photo spot',
    s2Tip: 'Taking photos of each other? The photographer stays here, and the other person steps forward.', s2Go: 'I took my photo',
    hall: 'Geunjeongjeon Hall', s3Why: 'The main throne hall, where kings were enthroned and major state ceremonies took place.',
    s3LookTitle: 'Find the small stone markers', s3Look: 'Each one is carved with a court rank. At major ceremonies, officials paid their respects to the king in this courtyard.',
    more: 'Read more', nextTitle: 'How about Gyeonghoeru next?', nextBody: 'The pavilion on a pond where kings held banquets. About 4 minutes’ walk.', others: 'Choose another place on the map',
    credits: 'Photos', edited: 'Some are cropped.', only: 'In this mockup, only Geunjeongjeon leads to the next screen.',
  },
};
const NAMES = {
  gwanghwamun: ['광화문', 'Gwanghwamun'], heungnyemun: ['흥례문', 'Heungnyemun'], geunjeongmun: ['근정문', 'Geunjeongmun'],
  geunjeongjeon: ['근정전', 'Geunjeongjeon'], sajeongjeon: ['사정전', 'Sajeongjeon'], gyeonghoeru: ['경회루', 'Gyeonghoeru'],
};
const WHY = {
  gwanghwamun: ['경복궁의 정문이에요. 2010년에 원래 자리로 돌아왔습니다.', 'The main gate. It returned to its original spot in 2010.'],
  geunjeongjeon: ['왕이 즉위하고 나라의 큰 의식을 치르던 중심 건물이에요.', 'The main throne hall, where kings were enthroned.'],
  gyeonghoeru: ['왕이 외국 사신을 대접하고 잔치를 열던 연못 위 누각이에요.', 'A pavilion on a pond where kings entertained envoys and held banquets.'],
};
// The way linking the three, in metres (x east, y north): the straight axis, round 근정전, then west to the pond.
const WAY = [[-7, -478], [-7, -426], [0, -312], [4, -226], [8, -165], [36, -150], [36, -104], [10, -98], [-34, -98], [-46, -50]];
const SPOT = [7.8, -193.6]; // 43 m from the hall's front: worked out from its width, not checked on site

const CAMERA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" fill-rule="evenodd" d="M9 4h6l1.6 2.5H20a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.500a2 2 0 0 1 2-2h3.400zM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/></svg>';

const $ = (s) => document.querySelector(s);
const asked = new URLSearchParams(location.search).get('lang');
let lang = asked === 'en' ? 'en' : 'ko', picked = null;
const seen = new Set();
const say = (pair) => pair[lang === 'en' ? 1 : 0];

function el(tag, className, props = {}) {
  return Object.assign(document.createElement(tag), { className }, props);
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

function drawStart() {
  const box = $('#map1');
  const at = drawMap(box, { x: -28, width: 250, north: -8, south: -412, pad: [50, 70], colored: [...seen] });
  overlay(box, `<polyline points="${WAY.map((p) => at(p).join()).join(' ')}" fill="none" stroke="#fff" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline points="${WAY.map((p) => at(p).join()).join(' ')}" fill="none" stroke="#1657c6" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="1 7"/>`);
  label(box, at, 'heungnyemun', [17, -312], true);
  label(box, at, 'geunjeongmun', [19, -226], true);
  label(box, at, 'sajeongjeon', [28, -78], true);
  for (const [id, point] of [['gwanghwamun', [-7, -412]], ['geunjeongjeon', [8, -140]], ['gyeonghoeru', [-82, -8]]]) {
    const pin = el('button', `pin${seen.has(id) ? ' seen' : ''}`, { type: 'button' });
    pin.setAttribute('aria-pressed', String(picked === id));
    pin.append(el('img', '', { src: `img/${id}.jpg`, alt: '' }), el('span', '', { textContent: say(NAMES[id]) }));
    const [left, top] = at(point);
    Object.assign(pin.style, { left: `${left}px`, top: `${top}px` });
    pin.addEventListener('click', () => pick(id));
    box.append(pin);
  }
}

function drawSpot() {
  const box = $('#map2');
  const at = drawMap(box, { x: 7.8, width: 92, north: -119, south: SPOT[1], pad: [14, 54], colored: ['geunjeongjeon'] });
  const [sx, sy] = at(SPOT), [lx, ly] = at([-14, -150]), [rx, ry] = at([29.6, -150]);
  overlay(box, `<path d="M${sx} ${sy}L${lx} ${ly}L${rx} ${ry}Z" fill="#1657c6" fill-opacity=".16"/>
    <path d="M${lx} ${ly}L${sx} ${sy}L${rx} ${ry}" fill="none" stroke="#1657c6" stroke-width="2" stroke-dasharray="6 5"/>`);
  for (const className of ['halo', 'spot']) {
    const node = el('i', className, { innerHTML: className === 'spot' ? CAMERA : '' });
    Object.assign(node.style, { left: `${sx}px`, top: `${sy}px` });
    box.append(node);
  }
  const here = el('span', 'here', { textContent: TEXT[lang].here });
  Object.assign(here.style, { left: `${sx + 38}px`, top: `${sy}px` });
  box.append(here);
  label(box, at, 'geunjeongjeon', [7.8, -119.5]);
}

function pick(id) {
  picked = id;
  $('#overview').hidden = !!id;
  $('#place').hidden = !id;
  if (id) {
    $('#place-name').textContent = say(NAMES[id]);
    $('#place-why').textContent = say(WHY[id]);
    $('#place-photo').src = `img/${id}.jpg`;
  }
  drawStart();
}

const screens = $('#screens'), tabs = [...$('#tabs').children];
const shown = () => Math.round(screens.scrollLeft / screens.clientWidth);
function mark(i = shown()) {
  tabs.forEach((tab, n) => tab.setAttribute('aria-current', String(n === i)));
}
function show(i) {
  screens.scrollTo({ left: i * screens.clientWidth, behavior: 'instant' });
  if (i === 2) $('#s3').scrollTop = 0;
  mark(i);
}

let toastTimer;
function toast(text) {
  $('#toast').textContent = text;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('#toast').hidden = true), 2500);
}

function link(href, textContent) {
  return el('a', '', { href, textContent, target: '_blank', rel: 'noopener' });
}

function render() {
  document.documentElement.lang = lang;
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = TEXT[lang][node.dataset.t];
  for (const button of document.querySelectorAll('[data-lang]')) button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  $('#more').replaceChildren(...DATA.more[lang].map((textContent) => el('p', '', { textContent })));
  const credits = Object.entries(DATA.photos).flatMap(([id, p], i) => [i ? ', ' : '', `${say(NAMES[id])} `, link(p.page, p.author), ' (', link(p.licenseUrl, p.license), ')']);
  $('#credits').replaceChildren(`${TEXT[lang].credits}: `, ...credits, `. ${TEXT[lang].edited}`);
  pick(picked);
  drawSpot();
}

for (const button of document.querySelectorAll('[data-lang]')) button.addEventListener('click', () => { lang = button.dataset.lang; render(); });
tabs.forEach((tab, i) => tab.addEventListener('click', () => show(i)));
screens.addEventListener('scroll', () => mark(), { passive: true });
$('#start').addEventListener('click', () => show(1));
$('#place-go').addEventListener('click', () => (picked === 'geunjeongjeon' ? show(1) : toast(TEXT[lang].only)));
$('#place-back').addEventListener('click', () => pick(null));
$('#shot').addEventListener('click', () => { seen.add('geunjeongjeon'); pick(null); show(2); });
$('#next').addEventListener('click', () => { pick('gyeonghoeru'); show(0); });
$('#others').addEventListener('click', () => { pick(null); show(0); });
let width = innerWidth;
new ResizeObserver(() => {
  const i = tabs.findIndex((tab) => tab.getAttribute('aria-current') === 'true');
  drawStart();
  drawSpot();
  if (innerWidth !== width) show(Math.max(0, i));
  width = innerWidth;
}).observe($('#map2'));
render();
show(Math.min(2, Math.max(0, (Number(location.hash.slice(1)) || 1) - 1)));
