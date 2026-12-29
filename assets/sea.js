/* 背景の「夏の海」を作る。色と動きは sea.css、停止ボタンは app.js の renderFooter() が置く。 */
(() => {
  const KEY = 'tatetsu-sea-paused';
  const root = document.documentElement;
  const isPaused = () => root.classList.contains('sea-paused');
  if (localStorage.getItem(KEY) === '1') root.classList.add('sea-paused');

  // 横幅の半分でちょうど n 回うねる波。半分だけ流して戻すので継ぎ目が見えない
  const wave = (n, phase) => {
    let d = 'M-30 360';
    for (let x = -30; x <= 2430; x += 10) d += ` L${x} ${(26 + 20 * Math.sin(2 * Math.PI * n * x / 1200 + phase)).toFixed(1)}`;
    return `<svg viewBox="0 0 2400 300" preserveAspectRatio="none"><path d="${d} L2430 360Z"/></svg>`;
  };
  const cloud = '<svg viewBox="0 0 200 110"><path d="M40 104 A32 32 0 0 1 36 42 A38 38 0 0 1 104 26 A30 30 0 0 1 156 46 A29 29 0 0 1 160 104 Z"/></svg>';
  const rays = Array.from({ length: 10 }, (_, i) => `<path d="M106 60h12" transform="rotate(${i * 36} 60 60)"/>`).join('');

  // [高さ, 色, 周期, 上下の周期, うねりの数, 位相, 逆向き]
  const waves = [['46vh', '--w1', '30s', '5s', 4, 0, ''], ['31vh', '--w2', '24s', '4s', 5, 1.5, 'r'], ['17vh', '--w3', '18s', '3.5s', 6, 3, '']];
  // [上からの位置, 幅, 周期, 開始位置]
  const clouds = [['9vh', 'clamp(120px,17vw,230px)', 70, -12], ['26vh', 'clamp(80px,10vw,140px)', 95, -60],
                  ['44vh', 'clamp(100px,13vw,180px)', 82, -38], ['15vh', 'clamp(70px,8vw,110px)', 60, -47]];
  // [左からの位置 %, 直径 px, 周期, 開始位置, 色（k=サンゴ, y=黄, 空=水色）]
  const bubbles = [[4, 30, 17, -2, ''], [9, 16, 13, -8, 'k'], [15, 44, 22, -15, 'y'], [24, 14, 15, -5, ''], [38, 20, 19, -11, 'k'], [55, 16, 16, -3, ''],
                   [68, 24, 21, -17, 'y'], [80, 40, 20, -9, 'k'], [87, 18, 14, -6, ''], [93, 30, 18, -13, 'y'], [97, 14, 12, -1, '']];

  const sea = document.createElement('div');
  sea.className = 'sea';
  sea.setAttribute('aria-hidden', 'true');
  sea.innerHTML =
    `<div class="sun"><svg viewBox="0 0 120 120"><g>${rays}</g><circle cx="60" cy="60" r="36"/></svg></div>` +
    clouds.map(([t, s, d, o]) => `<div class="puff" style="--t:${t};--s:${s};--d:${d}s;--o:${o}s">${cloud}</div>`).join('') +
    waves.map(([h, c, d, b, n, p, r]) => `<div class="wave ${r}" style="--h:${h};--c:var(${c});--d:${d};--b:${b}">${wave(n, p)}</div>`).join('') +
    bubbles.map(([l, s, d, o, k]) => `<div class="bub ${k}" style="--l:${l}%;--s:${s}px;--d:${d}s;--o:${o}s"><i></i></div>`).join('');
  document.body.prepend(sea);

  // フッターに「背景の動きを止める / 動かす」ボタンを置く
  window.addSeaToggle = (parent, ja) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sea-toggle';
    const label = () => { btn.textContent = isPaused() ? (ja ? '背景を動かす' : 'Play background') : (ja ? '背景の動きを止める' : 'Pause background'); };
    btn.addEventListener('click', () => {
      root.classList.toggle('sea-paused');
      localStorage.setItem(KEY, isPaused() ? '1' : '0');
      label();
    });
    label();
    parent.append(btn);
  };
})();
