// Génère grand-prix/grand-prix.svg : le calendrier de contributions façon Grand Prix.
// Les feux de départ s'allument puis s'éteignent, la grille se remplit en rouge
// (jaune pour les plus gros jours), une monoplace tourne sur la piste en dessous
// et les témoins de régime du volant s'allument selon la série en cours.
//
// Utilisation : GITHUB_TOKEN=... USERNAME=... node .github/scripts/grand-prix.mjs
// Pour tester sans réseau : MOCK=chemin/vers/donnees.json (même forme que la réponse GraphQL).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const OUT = 'grand-prix/grand-prix.svg';
const RED = '#d40000', YEL = '#fff200';

async function loadCalendar() {
  if (process.env.MOCK) return JSON.parse(readFileSync(process.env.MOCK, 'utf8'));
  const query = `query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel weekday } }
        }
      }
    }
  }`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { login: process.env.USERNAME } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  return json.data.user.contributionsCollection.contributionCalendar;
}

const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const MONTHS = ['JAN', 'FÉV', 'MAR', 'AVR', 'MAI', 'JUN', 'JUL', 'AOÛ', 'SEP', 'OCT', 'NOV', 'DÉC'];
const fmt = n => n.toLocaleString('fr-FR').replace(/ | /g, ' ');

function stats(days) {
  let best = 0, run = 0, top = 0;
  for (const d of days) {
    run = d.contributionCount ? run + 1 : 0;
    best = Math.max(best, run);
    top = Math.max(top, d.contributionCount);
  }
  let current = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].contributionCount) current++;
    else if (i === days.length - 1) continue; // aujourd'hui n'est pas fini
    else break;
  }
  return { best, current, top };
}

// Petite monoplace vue de côté, dessinée pour ce calendrier (environ 100 × 26 px)
const CAR = `
  <path d="M86 -20 h12 v4 h-11 z" fill="#1a1a1a"/><rect x="90" y="-16" width="2" height="8" fill="#1a1a1a"/>
  <path d="M0 -3 L40 -8 L52 -12 L60 -12 L64 -18 L72 -18 L78 -13 L100 -10 L100 -2 L0 -1 Z" fill="${RED}"/>
  <path d="M20 -5 L76 -9 L77 -7 L20 -3 Z" fill="${YEL}"/>
  <circle cx="64" cy="-13" r="3" fill="${YEL}"/>
  <rect x="-3" y="-1" width="20" height="2" fill="#1a1a1a"/>
  <circle cx="21" cy="0" r="7" fill="#0a0a0a" stroke="#444" stroke-width="1"/>
  <circle cx="83" cy="0" r="8" fill="#0a0a0a" stroke="#444" stroke-width="1"/>`;

function render(cal) {
  const W = 900, H = 345;
  const weeks = cal.weeks;
  const days = weeks.flatMap(w => w.contributionDays);
  const { best, current, top } = stats(days);

  const left = 48, gridW = 820;
  const pitch = Math.min(15.5, gridW / weeks.length);
  const cs = pitch - 3, gridTop = 110;
  const fills = ['#1e1e1e', '#5c0000', '#9a0000', RED, YEL];
  const START = 2.2; // la grille se remplit après les feux de départ

  let cells = '', months = '', lastMonth = -1;
  weeks.forEach((w, col) => {
    const x = left + col * pitch;
    const first = w.contributionDays[0];
    const m = +first.date.slice(5, 7) - 1;
    if (m !== lastMonth) {
      if (col < weeks.length - 2 && (col === 0 || first.weekday === 0)) months += `<text x="${x.toFixed(1)}" y="${gridTop + 7 * pitch + 14}">${MONTHS[m]}</text>`;
      lastMonth = m;
    }
    for (const d of w.contributionDays) {
      const lv = LEVEL[d.contributionLevel] ?? 0;
      const y = gridTop + d.weekday * pitch;
      const delay = START + col * 0.02 + d.weekday * 0.03;
      const glow = lv === 4 ? ' filter="url(#glow)"' : '';
      cells += `<rect class="c" style="animation-delay:${delay.toFixed(2)}s" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cs.toFixed(1)}" height="${cs.toFixed(1)}" rx="2" fill="${fills[lv]}"${glow}/>`;
    }
  });

  // Feux de départ : 5 feux qui s'allument un par un puis s'éteignent ensemble
  let lights = '';
  for (let i = 0; i < 5; i++) {
    const x = 380 + i * 34;
    lights += `<rect x="${x - 13}" y="22" width="26" height="40" rx="4" fill="#0a0a0a" stroke="#333"/>
      <circle cx="${x}" cy="33" r="7" fill="#2a0000"/><circle class="sl" style="animation-delay:${(0.3 + i * 0.3).toFixed(1)}s" cx="${x}" cy="33" r="7" fill="#ff1a1a" filter="url(#glow)"/>
      <circle cx="${x}" cy="51" r="7" fill="#2a0000"/><circle class="sl" style="animation-delay:${(0.3 + i * 0.3).toFixed(1)}s" cx="${x}" cy="51" r="7" fill="#ff1a1a" filter="url(#glow)"/>`;
  }

  // Témoins de régime : 15 diodes (5 vertes, 5 rouges, 5 bleues), une par jour de série en cours
  let rev = '';
  const revColors = [...Array(5).fill('#00e04b'), ...Array(5).fill('#ff1a1a'), ...Array(5).fill('#2b8cff')];
  for (let i = 0; i < 15; i++) {
    const on = i < Math.min(current, 15);
    const x = 642 + i * 15;
    rev += `<circle cx="${x}" cy="38" r="5" fill="#1a1a1a"/>`;
    if (on) rev += `<circle class="rev" style="animation-delay:${(START + 0.5 + i * 0.08).toFixed(2)}s" cx="${x}" cy="38" r="5" fill="${revColors[i]}" filter="url(#glow)"/>`;
  }

  const trackY = gridTop + 7 * pitch + 46;
  const kerb = Array.from({ length: Math.ceil(W / 20) }, (_, i) => `<rect x="${i * 20}" y="0" width="20" height="5" fill="${i % 2 ? '#fff' : RED}"/>`).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Calendrier de contributions : ${fmt(cal.totalContributions)} contributions">
<defs>
  <pattern id="carbon" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#0e0e0e"/><rect width="4" height="4" fill="#151515"/><rect x="4" y="4" width="4" height="4" fill="#151515"/></pattern>
  <filter id="glow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <g id="kerb">${kerb}</g>
</defs>
<style>
  text{font-family:"Arial Black","Helvetica Neue",Arial,sans-serif;font-weight:900;fill:#bdbdbd}
  .c{opacity:0;transform-box:fill-box;transform-origin:center;animation:pop .35s cubic-bezier(.3,1.6,.5,1) forwards}
  @keyframes pop{from{opacity:0;transform:scale(0)}to{opacity:1;transform:scale(1)}}
  .sl{opacity:0;animation:sl ${START}s steps(1) forwards}
  @keyframes sl{0%{opacity:1}99%{opacity:1}100%{opacity:0}}
  .rev{opacity:0;animation:rev .2s ease forwards,blink 1.2s steps(1) ${START + 2}s infinite}
  @keyframes rev{to{opacity:1}}
  @keyframes blink{50%{opacity:.25}}
  .car{animation:lap 7s linear ${START}s infinite both}
  @keyframes lap{from{transform:translateX(-140px)}to{transform:translateX(${W + 40}px)}}
  .dash{animation:dash .4s linear infinite}
  @keyframes dash{to{transform:translateX(-40px)}}
  @media (prefers-reduced-motion:reduce){*{animation:none!important}.c,.rev{opacity:1}.sl{opacity:0}}
</style>

<rect width="${W}" height="${H}" fill="url(#carbon)"/>
<rect width="${W}" height="6" fill="${RED}"/><rect y="6" width="${W}" height="3" fill="${YEL}"/>

<text x="34" y="50" font-size="26" font-style="italic" fill="#fff" style="fill:#fff">GRAND PRIX</text>
<text x="36" y="72" font-size="12" letter-spacing="4" style="fill:${YEL}">12 MOIS DE CODE</text>
${lights}
<text x="642" y="66" font-size="9" letter-spacing="2">SÉRIE EN COURS</text>
${rev}

<g>${cells}</g>
<g font-size="10" font-weight="700" font-family="Arial,sans-serif">${months}</g>

<!-- Piste -->
<g transform="translate(0 ${trackY - 22})"><use href="#kerb"/></g>
<rect x="0" y="${trackY - 17}" width="${W}" height="34" fill="#202020"/>
<g class="dash">${Array.from({ length: Math.ceil(W / 40) + 2 }, (_, i) => `<rect x="${i * 40}" y="${trackY - 1}" width="20" height="2" fill="#555"/>`).join('')}</g>
<g transform="translate(0 ${trackY + 17})"><use href="#kerb"/></g>
<g transform="translate(0 ${trackY + 9})"><g class="car">${CAR}</g></g>

<g font-size="11" letter-spacing="1">
  <text x="48" y="${H - 22}"><tspan style="fill:${YEL}">${fmt(cal.totalContributions)}</tspan> CONTRIBUTIONS</text>
  <text x="${W / 2}" y="${H - 22}" text-anchor="middle">POLE : <tspan style="fill:${YEL}">${top}</tspan> EN UN JOUR</text>
  <text x="${W - 48}" y="${H - 22}" text-anchor="end">PLUS LONGUE SÉRIE : <tspan style="fill:${YEL}">${best}</tspan> J</text>
</g>
</svg>
`;
}

const cal = await loadCalendar();
mkdirSync('grand-prix', { recursive: true });
writeFileSync(OUT, render(cal));
console.log(`${OUT} : ${cal.totalContributions} contributions`);
