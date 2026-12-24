// Three ways to picture the people of 근정전, for comparison on a phone. Nothing here belongs to the app yet.
import { MORE } from './data.js';

const TEXT = {
  ko: {
    mock: '시안', pickA: '1 그날의 마당', pickB: '2 한 사람', pickC: '3 옛날이야기', brand: '경복궁 쉬운 안내', hall: '근정전',
    next: '다음 장소 · 걸어서 약\u00a04분', nextName: '경회루', only: '시안에는 근정전만 있어요.', drawn: '기록을 바탕으로 상상해 그렸어요',
    then: '1867년 그날', now: '지금', aLead: '150여 년 전 겨울, 이 마당에서 신하들이 줄지어 무릎을 꿇고 왕에게 축하 인사를 올렸어요.', aHint: '그림을 옆으로 밀어 둘러보고, ‘지금’을 눌러 비교해 보세요.',
    whoTitle: '이 사람들은 누구일까요?',
    whoRed: '붉은 옷', whoRedIs: '높은 신하들이에요. 금빛 관을 쓰고 앞쪽에 자리했어요.',
    whoGreen: '짙은 초록 옷', whoGreenIs: '그 아래 신하들이에요. 검은 모자를 쓰고 뒤쪽에 자리했어요.',
    whoKing: '빈 의자', whoKingIs: '왕의 자리예요. 옛 궁중 행사 그림에서도 왕을 그리지 않고 빈 의자로 나타냈어요.',
    whoPencil: '연필로 그린 사람들', whoPencilIs: '군사와 의식을 돕던 사람들이에요. 그날 무엇을 입었는지 확인하지 못해 색을 칠하지 않았어요.',
    cTitle: '열다섯 살 왕이 새 궁궐로 오던 날', c1: '어느 겨울 아침, 만 열다섯 살 왕 고종이 창덕궁을 나섰어요. 1867년의 일입니다.', cMap: '왕이 지나온 길을 간단히 그린 약도예요.',
    c2: '종각 모퉁이를 돌고 관청이 늘어선 육조거리를 지나, 광화문으로 들어왔습니다. 궁궐에는 270여 년 만에 다시 지은 근정전이 서 있었어요.',
    c3: '왕은 붉은 예복으로 갈아입고, 근정전 뒷문으로 걸어 들어와 자리에 앉았어요.', cThrone: '왕의 모습은 그리지 않았어요. 옛 궁중 행사 그림도 왕을 빈 의자로 나타냈거든요.',
    c4: '마당에는 신하들이 등급에 따라 줄지어 있었습니다. 구령에 맞춰 네 번씩 네 차례, 모두 열여섯 번 절했어요.',
    c5: '그 사이에 무릎을 꿇고 두 손을 모아 이마에 올린 채, 다 함께 외쳤습니다.', cheer: '“천세!”', cheerIs: '천 년을 누리시라는 뜻이에요.',
    cClothes: '옷을 보면 높고 낮음을 알 수 있었어요', cNow: '지금 마당에서 찾아보세요', cNowIs: '작은 돌기둥마다 벼슬의 등급이 새겨져 있어요. 신하들이 어디에 설지 알려주던 돌입니다.',
    more: '더 읽기', about: '그림은 어떻게 그렸나요?',
    about1: '왕이 온 길, 절한 횟수, 두 손을 이마에 올린 모습, 맑은 날씨는 1867년 음력 11월 16일의 『승정원일기』를 따랐어요.',
    about2: '옷과 줄 선 자리는 이듬해 같은 마당의 의식을 그린 병풍을 따랐어요. 그날 몇 명이 있었는지는 알 수 없습니다.',
    about3: '왕의 모습과 음악, 깃발처럼 확인하지 못한 것은 그리지 않았어요.',
  },
  en: {
    mock: 'Mock', pickA: '1 That day', pickB: '2 One man', pickC: '3 A tale', brand: 'Gyeongbokgung Easy Guide', hall: 'Geunjeongjeon',
    next: 'Next · About 4 min walk', nextName: 'Gyeonghoeru', only: 'This mockup covers Geunjeongjeon only.', drawn: 'Imagined from historical records',
    then: 'That day, 1867', now: 'Today', aLead: 'One winter day some 150 years ago, officials knelt here in rows to congratulate their king.', aHint: 'Swipe the picture to look around. Tap “Today” to compare.',
    whoTitle: 'Who are these people?',
    whoRed: 'Red robes', whoRedIs: 'Senior officials. They wore gilded crowns and took the front rows.',
    whoGreen: 'Dark green robes', whoGreenIs: 'Officials of lower rank. They wore black hats and stood behind.',
    whoKing: 'The empty seat', whoKingIs: 'The king’s place. In paintings of court events, an empty throne stood for the king.',
    whoPencil: 'Figures in pencil', whoPencilIs: 'Soldiers and ceremony staff. We could not confirm what they wore that day, so we left them uncoloured.',
    cTitle: 'The day a 15-year-old king came to his new palace', c1: 'One winter morning King Gojong, just fifteen, set out from Changdeokgung Palace. The year was 1867.', cMap: 'A simple sketch of the king’s route.',
    c2: 'He turned the corner at the Jonggak bell pavilion, passed along the street of government offices and entered through Gwanghwamun. Inside stood Geunjeongjeon, rebuilt after more than 270 years.',
    c3: 'The king changed into a red ceremonial robe, walked in through the back door of the hall and took his seat.', cThrone: 'We have not drawn the king. Paintings of court events, too, showed him as an empty throne.',
    c4: 'In the courtyard, officials were lined up by rank. On command they bowed four times, and did so four times over: sixteen bows in all.',
    c5: 'In between, on their knees, they raised their joined hands to their foreheads and called out together:', cheer: '“Cheonse!”', cheerIs: 'It means “a thousand years”: long live the king.',
    cClothes: 'Clothes showed rank', cNow: 'Find it in the courtyard today', cNowIs: 'Each small stone marker is carved with a court rank. It showed officials where to stand.',
    more: 'Read more', about: 'How were these pictures made?',
    about1: 'The king’s route, the number of bows, the hands raised to the forehead and the clear weather follow the royal secretariat’s diary (Seungjeongwon ilgi) for that day in 1867.',
    about2: 'The clothes and the rows follow a painted screen of a ceremony held in the same courtyard the next year. How many people were there that day is not known.',
    about3: 'Things we could not confirm, such as the king’s looks, the music and the flags, are left out.',
  },
};
const STEPS = {
  ko: [
    ['높은 신하 한 사람을 따라가 볼까요?', '1867년 겨울, 근정전에서 큰 의식이 열린 날이에요. 높은 신하는 붉은 옷에 금빛 관을 썼어요.'],
    ['내 자리는 돌이 알려줘요', '마당의 돌마다 벼슬의 등급이 새겨져 있어요. 높은 신하일수록 왕과 가까운 앞쪽에 섰습니다.'],
    ['절은 모두 열여섯 번', '구령에 맞춰 네 번 절해요. 의식이 끝날 때까지 이렇게 네 차례를 했어요.'],
    ['“천세!”', '무릎을 꿇고 두 손을 모아 이마에 올린 채 다 함께 외쳤어요. 천 년을 누리시라는 뜻이에요.'],
    ['이제 그 자리에 서 보세요', '지금도 마당에는 등급을 새긴 돌이 서 있어요. 돌 옆에서 근정전을 바라보세요.'],
  ],
  en: [
    ['Follow one senior official', 'It is winter 1867, and a great ceremony is being held at Geunjeongjeon. Senior officials wore red robes and gilded crowns.'],
    ['A stone marks his place', 'Each stone in the courtyard is carved with a court rank. The higher the rank, the closer to the king.'],
    ['Sixteen bows in all', 'On command, he bows four times. Before the ceremony was over, they had done this four times.'],
    ['“Cheonse!”', 'On their knees, hands joined and raised to their foreheads, they all called out: “A thousand years!”'],
    ['Now stand there yourself', 'Stones carved with the ranks still line the courtyard. Stand beside one and look up at the hall.'],
  ],
};
const CREDITS = {
  ko: ['사진: 근정전 ', ', 경회루 ', '. 일부는 잘라서 썼어요. 자료: 승정원일기·고종실록(국사편찬위원회), 1868년 병풍(', '), 한국민족문화대백과사전. 산 능선 AWS Terrain Tiles, 지도 자료 '],
  en: ['Photos: Geunjeongjeon ', ', Gyeonghoeru ', '. Some are cropped. Sources: Seungjeongwon ilgi and Gojong sillok (National Institute of Korean History), 1868 screen (', '), Encyclopedia of Korean Culture. Ridge line: AWS Terrain Tiles. Map data '],
};

const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
let lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'ko', step = 0;

for (const slot of all('.tail')) slot.append($('#tail').content.cloneNode(true));

function link(href, textContent) {
  return Object.assign(document.createElement('a'), { href, textContent, target: '_blank', rel: 'noopener' });
}
const by = (author, page) => [link(page, author), ' (', link('https://creativecommons.org/licenses/by-sa/4.0', 'CC BY-SA 4.0'), ')'];

// 창덕궁 → 종로 → 종각 → 육조거리 → 광화문, the stops named in the diary. A sketch, roughly to scale.
function drawRoute() {
  const [from, bell, street, gate] = lang === 'ko' ? ['창덕궁', '종각', '육조거리', '광화문'] : ['Changdeokgung', 'Jonggak', 'Offices street', 'Gwanghwamun'];
  const way = 'M282 52L286 146L172 154L78 148L80 78';
  const dot = (x, y, r = 5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="#a8332a" stroke-width="3"/>`;
  const text = (x, y, s, anchor = 'middle', weight = 700) => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="13.5" font-weight="${weight}" fill="#17283a">${s}</text>`;
  $('#route').innerHTML = `<rect width="335" height="190" rx="14" fill="#f1e6cb"/><rect x="42" y="18" width="78" height="54" rx="4" fill="#dfe6cf" stroke="#8b9a73" stroke-width="2"/><rect x="246" y="14" width="72" height="34" rx="4" fill="#dfe6cf" stroke="#8b9a73" stroke-width="2"/>
    <path d="${way}" fill="none" stroke="#fffaf0" stroke-width="13" stroke-linejoin="round" stroke-linecap="round"/><path d="${way}" fill="none" stroke="#a8332a" stroke-width="3" stroke-dasharray="1 8" stroke-linejoin="round" stroke-linecap="round"/>
    ${dot(282, 52)}${dot(172, 154)}${dot(80, 78, 6)}${text(282, 36, from)}${text(172, 178, bell)}${text(92, 118, street, 'start')}${text(81, 42, lang === 'ko' ? '경복궁' : 'Gyeongbokgung').replace('13.5', lang === 'ko' ? '13.5' : '10')}${text(92, 90, gate, 'start')}`;
  if (lang === 'en') $('#route').querySelectorAll('text')[0].setAttribute('font-size', '10');
}

function showStep() {
  const [title, body] = STEPS[lang][step];
  all('.shots img').forEach((img, i) => img.classList.toggle('shown', i === step));
  all('.steps i').forEach((bar, i) => bar.classList.toggle('done', i <= step));
  $('#step-title').textContent = title;
  $('#step-text').textContent = body;
  $('#back').disabled = step === 0;
  $('#on').disabled = step === STEPS.ko.length - 1;
  $('#drawnB').hidden = step === STEPS.ko.length - 1;
}

function setTime(then) {
  $('.window').classList.toggle('now', !then);
  $('#drawn').hidden = !then;
  for (const button of all('[data-when]')) button.setAttribute('aria-pressed', String((button.dataset.when === 'then') === then));
}

const centre = () => { const pano = $('#pano'); pano.scrollLeft = (pano.scrollWidth - pano.clientWidth) * .83; };
function show() {
  const id = /^#[abc]$/.test(location.hash) ? location.hash.slice(1) : 'a';
  for (const main of all('main')) main.hidden = main.id !== id;
  for (const a of all('#pick a')) a.setAttribute('aria-current', String(a.hash === `#${id}`));
  $(`#${id}`).scrollTop = 0;
  if (id === 'a') { setTime(true); centre(); }
  if (id === 'b') { step = 0; showStep(); }
}

function render() {
  document.documentElement.lang = lang;
  for (const node of all('[data-t]')) node.textContent = TEXT[lang][node.dataset.t];
  for (const button of all('[data-lang]')) button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  for (const node of all('.more')) node.replaceChildren(...MORE[lang].map((textContent) => Object.assign(document.createElement('p'), { textContent })));
  const c = CREDITS[lang];
  for (const node of all('.credits')) node.replaceChildren(
    c[0], ...by('Basile Morin', 'https://commons.wikimedia.org/wiki/File:Front_view_of_the_Imperial_Throne_Hall_Geunjeongjeon_at_Gyeongbokgung_Palace_with_blue_sky_in_Seoul.jpg'),
    c[1], ...by('Frank Schulenburg', 'https://commons.wikimedia.org/wiki/File:Gyeonghoeru_(Royal_Banquet_Hall)_at_Gyeongbokgung_Palace,_Seoul.jpg'),
    c[2], link('https://collections.lacma.org/object/99619', 'LACMA'), c[3], link('https://www.openstreetmap.org/copyright', '© OpenStreetMap'), '.');
  $('#back').setAttribute('aria-label', lang === 'ko' ? '이전 장면' : 'Previous scene');
  $('#on').setAttribute('aria-label', lang === 'ko' ? '다음 장면' : 'Next scene');
  drawRoute();
  showStep();
}

let timer;
$('#next').addEventListener('click', (event) => {
  event.preventDefault();
  $('#toast').textContent = TEXT[lang].only;
  $('#toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($('#toast').hidden = true), 2000);
});
for (const button of all('[data-lang]')) button.addEventListener('click', () => { lang = button.dataset.lang; render(); });
for (const button of all('[data-when]')) button.addEventListener('click', () => setTime(button.dataset.when === 'then'));
$('#on').addEventListener('click', () => { step += 1; showStep(); });
$('#back').addEventListener('click', () => { step -= 1; showStep(); });
new ResizeObserver(centre).observe($('#pano'));
addEventListener('hashchange', show);
render();
show();
