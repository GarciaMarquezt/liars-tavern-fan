// 原创角色与表情头像：纯 SVG，无外部图片依赖。
// 每位角色有 7 种表情：idle 平静 / smug 得意 / nervous 心虚 / shocked 震惊 / angry 恼火 / happy 开心 / defeated 出局。

export const CHARACTERS = [
  {
    id: 'morris', name: '莫里斯', title: '老烟枪', short: '莫里斯',
    tag: '笑面虎。烟斗里飘出来的，一半是烟，一半是谎话。',
    bg: '#243b31', outfit: '#3f5f4b', outfitDark: '#2a4234', accent: '#e0a94f',
    skin: '#d7a077', skinShade: '#b9825c', hair: '#3c2a21', hatColor: '#527a5e', lips: '#7c4636'
  },
  {
    id: 'vera', name: '薇拉', title: '红寡妇', short: '薇拉',
    tag: '越动听的话越要留个心眼。她举杯的时候，通常已经算好了三步。',
    bg: '#3a1c22', outfit: '#6d2531', outfitDark: '#4a1822', accent: '#f0b35a',
    skin: '#f0c6a4', skinShade: '#cf9b79', hair: '#24161a', hatColor: '#8f2d36', lips: '#a32838'
  },
  {
    id: 'otto', name: '奥托', title: '敲钟人', short: '奥托',
    tag: '话少，但每一句都像在敲钟。你永远不知道钟声里藏没藏私货。',
    bg: '#1d2b3d', outfit: '#2f4662', outfitDark: '#1d2c41', accent: '#d9ad63',
    skin: '#c8b39b', skinShade: '#a58e77', hair: '#1b2738', hatColor: '#233750', lips: '#7b5448'
  },
  {
    id: 'luna', name: '露娜', title: '夜莺', short: '露娜',
    tag: '唱得比说得好听，骗得比唱得动听。别盯着她的耳坠发呆。',
    bg: '#2c1d3d', outfit: '#573a75', outfitDark: '#3a2750', accent: '#e8c36a',
    skin: '#e8b892', skinShade: '#c79670', hair: '#d9a441', hatColor: '#6d4c8a', lips: '#9a334a'
  },
  {
    id: 'afu', name: '阿福', title: '账房先生', short: '阿福',
    tag: '算盘打得响，假账也做得平。他说“只叫了两张”的时候，最好对对数。',
    bg: '#35261b', outfit: '#71502f', outfitDark: '#4d3520', accent: '#f0d08a',
    skin: '#dcae82', skinShade: '#b98a60', hair: '#2a1d17', hatColor: '#8f5f34', lips: '#84513d'
  },
  {
    id: 'joe', name: '老乔', title: '掘墓人', short: '老乔',
    tag: '见惯了别人的最后一局。他不爱笑，一笑就有人要喝罚酒。',
    bg: '#262a22', outfit: '#454a3e', outfitDark: '#2d3128', accent: '#c9a25e',
    skin: '#c69873', skinShade: '#a17756', hair: '#5c4335', hatColor: '#4a4f42', lips: '#6f4739'
  }
];

export const EXPRESSIONS = ['idle', 'smug', 'nervous', 'shocked', 'angry', 'happy', 'defeated'];

export function characterById(id) {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}

const INK = '#2a1812';

function star(cx, cy, r, fill, opacity = 1) {
  return `<path d="M${cx} ${cy - r} L${cx + r * 0.28} ${cy - r * 0.28} L${cx + r} ${cy} L${cx + r * 0.28} ${cy + r * 0.28} L${cx} ${cy + r} L${cx - r * 0.28} ${cy + r * 0.28} L${cx - r} ${cy} L${cx - r * 0.28} ${cy - r * 0.28} Z" fill="${fill}" opacity="${opacity}"/>`;
}

function eyesMarkup(expr, cfg, side, x) {
  const c = cfg;
  if (expr === 'happy') {
    return `<path d="M${x - 6} 61 Q${x} 55 ${x + 6} 61" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
  }
  if (expr === 'defeated') {
    return `<path d="M${x - 4.5} 55.5 L${x + 4.5} 63.5 M${x + 4.5} 55.5 L${x - 4.5} 63.5" stroke="${INK}" stroke-width="2.3" stroke-linecap="round"/>`;
  }
  if (expr === 'smug') {
    return `<path d="M${x - 6} 59.5 Q${x} 55.5 ${x + 6} 59.5" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/><circle cx="${x}" cy="${61.2}" r="2.1" fill="${INK}"/><circle cx="${x - 0.7}" cy="${60.4}" r="0.65" fill="#fff8ea"/>`;
  }
  if (expr === 'nervous' || expr === 'shocked') {
    const rx = expr === 'shocked' ? 5.4 : 4.8;
    const ry = expr === 'shocked' ? 6 : 5.5;
    return `<ellipse cx="${x}" cy="59.5" rx="${rx}" ry="${ry}" fill="#fff8ea" stroke="${INK}" stroke-width="1.5"/><circle cx="${x + (expr === 'shocked' ? 0.4 : -0.5)}" cy="60.3" r="${expr === 'shocked' ? 1.25 : 1.9}" fill="${INK}"/>`;
  }
  if (expr === 'angry') {
    return `<ellipse cx="${x}" cy="60" rx="4.4" ry="3.6" fill="#fff8ea" stroke="${INK}" stroke-width="1.4"/><circle cx="${x}" cy="60.6" r="2.2" fill="${INK}"/>`;
  }
  if (expr === 'idle' && c.id === 'vera') {
    return `<path d="M${x - 6} 60 Q${x} 55.5 ${x + 6} 60 Q${x} 63.5 ${x - 6} 60 Z" fill="#fff8ea" stroke="${INK}" stroke-width="1.4"/><circle cx="${x}" cy="59.8" r="2.2" fill="${INK}"/><circle cx="${x - 0.7}" cy="59" r="0.65" fill="#fff8ea"/><path d="M${x + (side === 'L' ? -5 : 5)} 57.5 l${side === 'L' ? -2.5 : 2.5} -1.6" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>`;
  }
  return `<ellipse cx="${x}" cy="59.5" rx="3.1" ry="3.7" fill="${INK}"/><circle cx="${x - 0.9}" cy="58.3" r="0.95" fill="#fff7e8"/>`;
}

function browsMarkup(expr, cfg) {
  const thick = cfg.id === 'joe' ? 3.1 : 2.2;
  const left = { x: 48, y: 50.5 };
  const right = { x: 72, y: 50.5 };
  const line = (x, y1, h, flip, dy = 0) => {
    // flip=false: 左眉（外侧低、内侧高/低由 y1→y2 决定）；镜像给右眉
    const y2 = y1 + dy;
    if (!flip) return `<path d="M${x - 6.5} ${y1} L${x + 6.5} ${y2}" stroke="${INK}" stroke-width="${thick}" stroke-linecap="round"/>`;
    return `<path d="M${x + 6.5} ${y1} L${x - 6.5} ${y2}" stroke="${INK}" stroke-width="${thick}" stroke-linecap="round"/>`;
  };
  if (expr === 'angry') return line(left.x, 47.5, 0, false, 4.6) + line(right.x, 47.5, 0, true, 4.6);
  if (expr === 'nervous') return line(left.x, 52.5, 0, false, -3.3) + line(right.x, 52.5, 0, true, -3.3);
  if (expr === 'shocked') return `<path d="M${left.x - 6} 46 Q${left.x} 42.5 ${left.x + 6} 46" fill="none" stroke="${INK}" stroke-width="${thick}" stroke-linecap="round"/><path d="M${right.x - 6} 46 Q${right.x} 42.5 ${right.x + 6} 46" fill="none" stroke="${INK}" stroke-width="${thick}" stroke-linecap="round"/>`;
  if (expr === 'defeated') return line(left.x, 52.5, 0, false, -3.6) + line(right.x, 52.5, 0, true, -3.6);
  if (expr === 'smug') return `<path d="M${left.x - 6} 51 Q${left.x} 49.5 ${left.x + 6} 51" fill="none" stroke="${INK}" stroke-width="${thick}" stroke-linecap="round"/><path d="M${right.x - 6} 48.5 Q${right.x} 46 ${right.x + 6} 48.8" fill="none" stroke="${INK}" stroke-width="${thick}" stroke-linecap="round"/>`;
  if (expr === 'happy') return `<path d="M${left.x - 6} 49.5 Q${left.x} 47 ${left.x + 6} 49.5" fill="none" stroke="${INK}" stroke-width="${thick}" stroke-linecap="round"/><path d="M${right.x - 6} 49.5 Q${right.x} 47 ${right.x + 6} 49.5" fill="none" stroke="${INK}" stroke-width="${thick}" stroke-linecap="round"/>`;
  return `<path d="M${left.x - 6} 51 Q${left.x} 49.5 ${left.x + 6} 51" fill="none" stroke="${INK}" stroke-width="${thick}" stroke-linecap="round"/><path d="M${right.x - 6} 51 Q${right.x} 49.5 ${right.x + 6} 51" fill="none" stroke="${INK}" stroke-width="${thick}" stroke-linecap="round"/>`;
}

function mouthMarkup(expr, cfg) {
  const lip = cfg.lips;
  if (expr === 'shocked') {
    return `<ellipse cx="60" cy="80" rx="5.4" ry="7" fill="#2a1512" stroke="${INK}" stroke-width="1.6"/><ellipse cx="60" cy="83.2" rx="3" ry="2.2" fill="#8a3a38"/>`;
  }
  if (expr === 'happy') {
    return `<path d="M49 76 Q60 89 71 76 Q60 78.5 49 76 Z" fill="#331616" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/><path d="M53.5 77.2 Q60 78.2 66.5 77.2 L65 80 Q60 81 55 80 Z" fill="#fff4dd"/>`;
  }
  if (expr === 'angry') {
    return `<path d="M51 82.5 Q60 75 69 82.5" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><path d="M54 78.8 Q60 81 66 78.8" fill="none" stroke="${lip}" stroke-width="1.8" stroke-linecap="round"/>`;
  }
  if (expr === 'nervous') {
    return `<path d="M50 79 Q54 76.2 57 79 Q60 81.8 63 79 Q66 76.2 70 79" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`;
  }
  if (expr === 'defeated') {
    return `<path d="M51 82 Q55.5 78 60 80.5 Q64.5 83 69 79" fill="none" stroke="${INK}" stroke-width="2.3" stroke-linecap="round"/>`;
  }
  if (expr === 'smug') {
    return `<path d="M50.5 78 Q58 82 69.5 75.5" fill="none" stroke="${lip}" stroke-width="2.8" stroke-linecap="round"/><path d="M68.8 73.8 Q71.2 74.8 69.6 77.2" fill="none" stroke="${lip}" stroke-width="2" stroke-linecap="round"/>`;
  }
  // idle
  return `<path d="M52 78 Q60 81.5 68 77.5" fill="none" stroke="${lip}" stroke-width="2.6" stroke-linecap="round"/>`;
}

function extrasMarkup(expr, cfg) {
  const parts = [];
  if (expr === 'nervous') {
    parts.push(`<path d="M91 50 C88 56 88 61 91.5 62 C95 61 94.5 56 91 50 Z" fill="#9bd4ea" stroke="#4c8aa3" stroke-width="1"/>`);
    parts.push(`<path d="M38 57 l-2 5 M94 45 l4 2" stroke="#f4e7cc" stroke-width="1.8" stroke-linecap="round" opacity=".8"/>`);
  }
  if (expr === 'shocked') {
    parts.push(`<path d="M18 30 l-6 -5 M102 30 l6 -5 M15 46 l-7 0 M105 46 l7 0" stroke="#f0c277" stroke-width="2.4" stroke-linecap="round"/>`);
  }
  if (expr === 'angry') {
    parts.push(`<path d="M88 38 q5 -6 9 0 M96 31 q5 -6 9 0" fill="none" stroke="#d95b4a" stroke-width="2.2" stroke-linecap="round"/>`);
  }
  if (expr === 'happy') {
    parts.push(star(20, 36, 4.2, '#f0c277', 0.9) + star(101, 38, 3.2, '#f0c277', 0.8));
  }
  if (expr === 'defeated') {
    parts.push(`<path d="M22 30 q4 4 0 8 M98 30 q-4 4 0 8" fill="none" stroke="#a99c8a" stroke-width="2" stroke-linecap="round" opacity=".7"/>`);
  }
  if (cfg.id === 'vera' && expr !== 'shocked') {
    parts.push(`<circle cx="72.5" cy="72" r="1.25" fill="${INK}"/>`);
  }
  return parts.join('');
}

function hatBack(cfg) {
  const c = cfg;
  if (c.id === 'otto') {
    return `<path d="M20 98 C8 58 24 14 60 10 C96 14 112 58 100 98 C84 84 36 84 20 98 Z" fill="${c.outfitDark}"/><path d="M27 86 C18 52 32 21 60 17 C88 21 102 52 93 86" fill="none" stroke="${c.accent}" stroke-width="1.4" opacity=".35"/>`;
  }
  if (c.id === 'vera') {
    return `<path d="M28 60 C24 34 36 22 60 22 C84 22 96 34 92 60 C86 74 78 80 80 96 L40 96 C42 80 34 74 28 60 Z" fill="${c.hair}"/>`;
  }
  if (c.id === 'luna') {
    return `<path d="M32 70 C26 40 38 24 60 24 C82 24 94 40 88 70 C84 82 78 80 78 92 L42 92 C42 80 36 82 32 70 Z" fill="${c.hair}"/>`;
  }
  return '';
}

function hatFront(cfg) {
  const c = cfg;
  if (c.id === 'morris') {
    return `<path d="M31 48 C30 29 42 16 60 15 C80 14 93 29 89 48 Z" fill="${c.hatColor}"/><path d="M42 31 Q60 24 78 31" fill="none" stroke="#ffffff" stroke-opacity=".18" stroke-width="2" stroke-linecap="round"/><path d="M29 47 Q60 36 98 49 Q82 57 58 54 Q40 55 29 47 Z" fill="${c.outfitDark}"/><circle cx="60" cy="16.5" r="2.6" fill="${c.accent}"/>`;
  }
  if (c.id === 'vera') {
    return `<ellipse cx="60" cy="42" rx="49" ry="9.5" fill="${c.hatColor}"/><path d="M38 42 C38 22 46 12 60 12 C74 12 82 22 82 42 Z" fill="${c.hatColor}"/><path d="M38 38 Q60 45 82 38 L82 43 Q60 50 38 43 Z" fill="${c.accent}"/><circle cx="63" cy="41" r="3.4" fill="${c.accent}" stroke="#7a4a1b" stroke-width="1"/><path d="M78 34 Q96 22 100 7 Q86 15 76 30 Z" fill="${c.accent}"/><path d="M79 33 Q88 23 95 14" fill="none" stroke="#7a4a1b" stroke-width="1" opacity=".6"/>`;
  }
  if (c.id === 'otto') {
    return `<path d="M29 82 C27 42 43 22 60 22 C77 22 93 42 91 82" fill="none" stroke="${c.accent}" stroke-width="2" opacity=".5"/><path d="M39 34 Q60 23 81 34" fill="none" stroke="#ffffff" stroke-width="1.6" opacity=".12"/>`;
  }
  if (c.id === 'luna') {
    return `<path d="M32 47 C27 25 45 11 62 13 C83 13 94 29 88 47 Q60 37 32 47 Z" fill="${c.hatColor}"/><path d="M36 40 Q52 23 70 19 M42 44 Q60 30 82 30 M50 42 Q66 36 87 40" fill="none" stroke="${c.accent}" stroke-width="1.7" opacity=".6" stroke-linecap="round"/><circle cx="60" cy="23" r="4.2" fill="${c.accent}" stroke="#8a6423" stroke-width="1.1"/><path d="M60 19.5 l1.2 2.4 2.6.3 -1.9 1.8.5 2.6 -2.4 -1.3 -2.4 1.3.5 -2.6 -1.9 -1.8 2.6 -.3 Z" fill="#fff3cf"/>`;
  }
  if (c.id === 'afu') {
    return `<circle cx="60" cy="13" r="10.5" fill="${c.hair}"/><path d="M51 15 Q60 20 69 15" fill="none" stroke="${c.accent}" stroke-width="2.4" stroke-linecap="round"/><path d="M34 55 C30 32 44 20 60 20 C76 20 90 32 86 55 Q74 42 60 42 Q46 42 34 55 Z" fill="${c.hair}"/><path d="M36 43 Q60 31 84 43" fill="none" stroke="#ffffff" stroke-width="1.5" opacity=".1"/>`;
  }
  // joe：光头 + 高光
  return `<path d="M43 33 Q60 24 77 33" fill="none" stroke="#fff5e0" stroke-width="3" stroke-linecap="round" opacity=".35"/><path d="M32 66 C28 60 29 52 33 47 M88 66 C92 60 91 52 87 47" fill="none" stroke="${c.hair}" stroke-width="4.2" stroke-linecap="round"/>`;
}

function glassesMarkup(cfg) {
  const c = cfg;
  if (c.id === 'afu') {
    return `<g fill="rgba(255,255,255,.07)" stroke="${c.accent}" stroke-width="2"><circle cx="48" cy="59.5" r="9"/><circle cx="72" cy="59.5" r="9"/></g><path d="M57 59.5 Q60 57 63 59.5" fill="none" stroke="${c.accent}" stroke-width="2"/><path d="M39 58 L33 56 M81 58 L87 56" stroke="${c.accent}" stroke-width="2" stroke-linecap="round"/>`;
  }
  if (c.id === 'morris') {
    return `<circle cx="72" cy="59.5" r="10.5" fill="rgba(255,255,255,.06)" stroke="${c.accent}" stroke-width="2"/><path d="M79 69 Q84 82 74 95" fill="none" stroke="${c.accent}" stroke-width="1.2" opacity=".8"/>`;
  }
  if (c.id === 'joe') {
    return `<path d="M42 53 L54 53 M66 53 L78 53" stroke="${c.hair}" stroke-width="3" stroke-linecap="round" opacity=".7"/>`;
  }
  return '';
}

export function portraitSVG(charId, expression = 'idle', { className = '' } = {}) {
  const c = characterById(charId);
  const expr = EXPRESSIONS.includes(expression) ? expression : 'idle';
  const pattern = c.id === 'luna'
    ? star(16, 22, 3, c.accent, 0.55) + star(104, 20, 2.3, c.accent, 0.45) + star(103, 86, 2, c.accent, 0.3)
    : `<circle cx="18" cy="22" r="2" fill="${c.accent}" opacity=".35"/><circle cx="103" cy="26" r="1.6" fill="${c.accent}" opacity=".3"/><circle cx="102" cy="84" r="2.2" fill="${c.accent}" opacity=".18"/>`;

  const beard = c.id === 'joe'
    ? `<path d="M35 64 C35 88 47 105 60 105 C73 105 85 88 85 64 C79 78 72 83 65 78 C62.5 76 57.5 76 55 78 C48 83 41 78 35 64 Z" fill="${c.hair}"/><path d="M49 93 Q60 99 71 93" fill="none" stroke="${c.accent}" stroke-width="1.8" opacity=".5" stroke-linecap="round"/>`
    : '';

  const mustache = c.id === 'morris'
    ? `<path d="M60 72 Q53 68.5 46 73.5 Q53 76.5 60 74.5 Q67 76.5 74 73.5 Q67 68.5 60 72 Z" fill="${c.hair}"/>`
    : '';

  const lunaEarring = c.id === 'luna'
    ? `<path d="M91 72 L93 77 L98 77.5 L94.2 80.8 L95.4 86 L91 83 L86.6 86 L87.8 80.8 L84 77.5 L89 77 Z" fill="${c.accent}" transform="translate(0,-4) scale(.9) translate(10,8)"/>`
    : '';

  const facePaint = c.id === 'otto'
    ? `<path d="M39 66 l3 7 M81 66 l-3 7" stroke="${c.accent}" stroke-width="2" stroke-linecap="round" opacity=".7"/>`
    : '';

  const dim = expr === 'defeated' ? `<rect x="0" y="0" width="120" height="120" rx="24" fill="rgba(16,12,10,.28)"/>` : '';
  const flush = (expr === 'angry' || expr === 'happy') ? `<ellipse cx="42" cy="69" rx="4.5" ry="2.2" fill="#d96b5e" opacity=".28"/><ellipse cx="78" cy="69" rx="4.5" ry="2.2" fill="#d96b5e" opacity=".28"/>` : '';

  return `<svg class="portrait-svg ${className}" viewBox="0 0 120 120" role="img" aria-label="${c.name}，${exprLabel(expr)}" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="120" height="120" rx="24" fill="${c.bg}"/>
    <circle cx="60" cy="56" r="50" fill="#ffffff" opacity=".035"/>
    <path d="M0 88 Q60 68 120 88 L120 120 L0 120 Z" fill="#000" opacity=".12"/>
    ${pattern}
    ${hatBack(c)}
    <path d="M10 120 C14 94 34 85 60 85 C86 85 106 94 110 120 Z" fill="${c.outfit}"/>
    <path d="M46 86 L60 98 L74 86 L67 84 L60 90 L53 84 Z" fill="${c.outfitDark}"/>
    <circle cx="60" cy="102" r="2.4" fill="${c.accent}" opacity=".9"/>
    <rect x="51" y="76" width="18" height="16" rx="6" fill="${c.skinShade}"/>
    <circle cx="34" cy="61" r="6" fill="${c.skinShade}"/>
    <circle cx="86" cy="61" r="6" fill="${c.skinShade}"/>
    <path d="M33 56 C33 34 45 24 60 24 C75 24 87 34 87 56 C87 76 75 89 60 89 C45 89 33 76 33 56 Z" fill="${c.skin}"/>
    <path d="M72 27 C82 34 87 45 86 58 C85 76 74 88 61 89 C72 84 78 74 78 59 C78 45 76 34 72 27 Z" fill="${c.skinShade}" opacity=".28"/>
    ${beard}
    ${browsMarkup(expr, c)}
    ${eyesMarkup(expr, c, 'L', 48)}
    ${eyesMarkup(expr, c, 'R', 72)}
    <path d="M60 61 Q57.5 67 60 69 Q62.5 68.5 63 66.5" fill="none" stroke="${c.skinShade}" stroke-width="1.8" stroke-linecap="round"/>
    ${flush}
    ${facePaint}
    ${mouthMarkup(expr, c)}
    ${mustache}
    ${glassesMarkup(c)}
    ${lunaEarring}
    ${hatFront(c)}
    ${extrasMarkup(expr, c)}
    ${dim}
  </svg>`;
}

export function exprLabel(expr) {
  return {
    idle: '平静', smug: '得意', nervous: '心虚', shocked: '震惊',
    angry: '恼火', happy: '开心', defeated: '出局'
  }[expr] || '平静';
}
