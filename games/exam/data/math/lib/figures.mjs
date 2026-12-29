// 附圖產生：依 figures/specs.json 的參數畫出 SVG；標示的數值與形狀都由同一組參數決定。
// 輸出遵守 games/exam/spec.md「題目附圖」：只用允許的元素與屬性，不寫顏色，樣式以 class 指定。

/** 每度的弧度。 */
const RAD = Math.PI / 180;
/** 統計圖、表格與量角器的字級；在 320 CSS px 寬的手機上仍有 12 CSS px 以上（檢查程式會計算）。 */
const SMALL = 16;

/** 數字取到小數第一位，縮短 SVG。 */
const r1 = (v) => Math.round(v * 10) / 10;
/** 跳脫文字。 */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** 路徑。 */
const path = (d, cls = 'f-line') => `<path class="${cls}" d="${d}"/>`;
/** 線段。 */
const line = (a, b, cls = 'f-line') => `<line class="${cls}" x1="${r1(a[0])}" y1="${r1(a[1])}" x2="${r1(b[0])}" y2="${r1(b[1])}"/>`;
/** 文字；`anchor` 為水平對齊，`size` 為字級。 */
const label = (p, s, o = {}) => `<text class="f-text" x="${r1(p[0])}" y="${r1(p[1])}" text-anchor="${o.anchor || 'middle'}" dy="0.35em" font-size="${o.size || 16}">${esc(s)}</text>`;
/** 多邊形。 */
const poly = (ps, cls = 'f-fill') => `<polygon class="${cls}" points="${ps.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ')}"/>`;
/** 長方形。 */
const rect = (x, y, w, h, cls = 'f-fill') => `<rect class="${cls}" x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}"/>`;
/** 圓。 */
const circle = (c, r, cls = 'f-line') => `<circle class="${cls}" cx="${r1(c[0])}" cy="${r1(c[1])}" r="${r1(r)}"/>`;
/** 圓心、半徑與角度（數學方向，逆時針）換成座標。 */
const at = (c, r, deg) => [c[0] + r * Math.cos(deg * RAD), c[1] - r * Math.sin(deg * RAD)];
/** 圓弧路徑（由 a 度逆時針到 b 度）。 */
const arc = (c, r, a, b) => {
  const [p, q] = [at(c, r, a), at(c, r, b)];
  return `M${r1(p[0])} ${r1(p[1])}A${r1(r)} ${r1(r)} 0 ${b - a > 180 ? 1 : 0} 0 ${r1(q[0])} ${r1(q[1])}`;
};

/** 各種附圖：傳入參數，回傳 `{ w, h, body }`。 */
export const FIGURES = {
  /** 由同一頂點畫出的角；`rays` 為各邊方向（度），`labels[i]` 標在第 i 與 i+1 邊之間；`protractor` 加畫量角器。 */
  rays({ rays, labels = [], names = [], protractor = false }) {
    const full = rays.some((d) => d > 180);
    const c = [160, full ? 130 : 165];
    const R = protractor ? 150 : full ? 105 : 130;
    let body = '';
    if (protractor) {
      body += path(`${arc(c, 135, 0, 180)}Z`, 'f-fill');
      for (let d = 0; d <= 180; d += 5) {
        body += line(at(c, 135, d), at(c, d % 10 ? 129 : 123, d), 'f-thin');
        // 0 與 180 的字往上移，才不會被底線壓住。
        const e = d === 0 ? 5 : d === 180 ? 175 : d;
        if (d % 30 === 0) body += label(at(c, 112, e), 180 - d, { size: 15 }) + label(at(c, 84, e), d, { size: 15 });
      }
    }
    rays.forEach((d, i) => { body += line(c, at(c, R, d)); if (names[i]) body += label(at(c, R + 14, d), names[i]); });
    labels.forEach((s, i) => {
      if (!s) return;
      const [a, b] = [rays[i], rays[i + 1]];
      const r = 26 + (i % 2) * 10;
      if (b - a === 90) body += path(`M${at(c, 16, a).map(r1).join(' ')}L${[c[0] + 16 * (Math.cos(a * RAD) + Math.cos(b * RAD)), c[1] - 16 * (Math.sin(a * RAD) + Math.sin(b * RAD))].map(r1).join(' ')}L${at(c, 16, b).map(r1).join(' ')}`, 'f-mark');
      else body += path(arc(c, r, a, b), 'f-mark');
      body += label(at(c, b - a < 35 ? 82 : 58, (a + b) / 2), s);
    });
    return { w: 320, h: full ? 260 : 195, body };
  },
  /**
   * 平面圖形。`shapes[].points` 為實際長度的座標（向上為正）；`sides` 標各邊（第 i 點到下一點）、`angles` 標各頂點的角、
   * `names` 標頂點名稱、`right` 為畫直角記號的頂點；`lines` 為圖內的線（高、對稱軸），`end` 是寫在線段右端的名稱；`fill: 'mark'` 為直角記號；`title` 寫在圖形下方。
   */
  shapes({ shapes, lines = [] }) {
    const all = [...shapes.flatMap((s) => s.points), ...lines.flatMap((l) => [l.from, l.to])];
    const xs = all.map((p) => p[0]);
    const ys = all.map((p) => p[1]);
    const [x0, y1] = [Math.min(...xs), Math.max(...ys)];
    const titled = shapes.some((s) => s.title);
    // 左右各留 76 寫邊長，總寬不超過 350；高不超過 260。
    const pad = 76;
    const k = Math.min(198 / (Math.max(...xs) - x0), (titled ? 165 : 185) / (y1 - Math.min(...ys)));
    /** 題目座標換成畫面座標。 */
    const map = (p) => [pad + (p[0] - x0) * k, 34 + (y1 - p[1]) * k];
    let body = '';
    let bottom = 0;
    for (const s of shapes) {
      const ps = s.points.map(map);
      const mid = [ps.reduce((a, p) => a + p[0], 0) / ps.length, ps.reduce((a, p) => a + p[1], 0) / ps.length];
      body += poly(ps, { none: 'f-line', second: 'f-fill2', mark: 'f-mark' }[s.fill]);
      bottom = Math.max(bottom, ...ps.map((p) => p[1]));
      const area = ps.reduce((a, p, i) => { const q = ps[(i + 1) % ps.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
      const turn = area > 0 ? 1 : -1;
      (s.sides || []).forEach((t, i) => {
        if (!t) return;
        const [a, b] = [ps[i], ps[(i + 1) % ps.length]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = [(turn * (b[1] - a[1])) / len, (-turn * (b[0] - a[0])) / len];
        body += label([(a[0] + b[0]) / 2 + n[0] * 15, (a[1] + b[1]) / 2 + n[1] * 14], t, { anchor: n[0] > 0.5 ? 'start' : n[0] < -0.5 ? 'end' : 'middle' });
      });
      ps.forEach((p, i) => {
        const [a, b] = [ps[(i + ps.length - 1) % ps.length], ps[(i + 1) % ps.length]];
        /** 由頂點往另一點的單位向量。 */
        const unit = (q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
        const [u, v] = [unit(a), unit(b)];
        if ((s.right || []).includes(i)) body += path(`M${r1(p[0] + u[0] * 12)} ${r1(p[1] + u[1] * 12)}L${r1(p[0] + (u[0] + v[0]) * 12)} ${r1(p[1] + (u[1] + v[1]) * 12)}L${r1(p[0] + v[0] * 12)} ${r1(p[1] + v[1] * 12)}`, 'f-mark');
        const w = [u[0] + v[0], u[1] + v[1]];
        const wl = Math.hypot(...w) || 1;
        const inner = turn * ((b[0] - p[0]) * (a[1] - p[1]) - (b[1] - p[1]) * (a[0] - p[0])) >= 0 ? 1 : -1;
        if (s.angles?.[i]) body += label([p[0] + (inner * w[0] / wl) * 30, p[1] + (inner * w[1] / wl) * 26], s.angles[i]);
        if (s.names?.[i]) { const d = [p[0] - mid[0], p[1] - mid[1]]; const l = Math.hypot(...d); body += label([p[0] + (d[0] / l) * 19, p[1] + (d[1] / l) * 17], s.names[i]); }
      });
    }
    for (const l of lines) {
      const [a, b] = [map(l.from), map(l.to)];
      body += line(a, b, l.dash === false ? 'f-line' : 'f-dash');
      if (l.end) body += label([b[0] + 8, b[1]], l.end, { anchor: 'start' });
      if (l.label) body += label([(a[0] + b[0]) / 2 + (l.dx ?? 8), (a[1] + b[1]) / 2 + (l.dy ?? 0)], l.label, { anchor: (l.dx ?? 8) < 0 ? 'end' : 'start' });
    }
    shapes.forEach((s) => { if (s.title) { const ps = s.points.map(map); body += label([(Math.min(...ps.map((p) => p[0])) + Math.max(...ps.map((p) => p[0]))) / 2, bottom + 36], s.title); } });
    return { w: r1((Math.max(...xs) - x0) * k + pad * 2), h: r1((y1 - Math.min(...ys)) * k + (titled ? 90 : 70)), body };
  },
  /** 長條圖（`kind: 'bar'`）或折線圖（`kind: 'line'`）；`from` 不為 0 時縱軸下方畫省略記號；`axis` 為橫軸的單位，標在右下角，刻度只寫數字；`values` 的 null 為還沒畫的點。 */
  chart({ kind, title, unit, labels, values, step, max, from = 0, axis = '' }) {
    const [L, T, W, H] = [50, 48, 274, 170];
    /** 數值換成縱座標。 */
    const y = (v) => T + H - (from ? 24 : 0) - ((v - from) / (max - from)) * (from ? H - 24 : H);
    let body = label([L + W / 2, 14], title) + label([L, 32], `（${unit}）`, { size: SMALL });
    for (let v = from; v <= max; v += step) body += line([L, y(v)], [L + W, y(v)], 'f-thin') + label([L - 7, y(v)], v, { anchor: 'end', size: SMALL });
    body += line([L, T], [L, T + H]) + line([L, T + H], [L + W, T + H]);
    if (from) body += label([L - 7, T + H], 0, { anchor: 'end', size: SMALL }) + path(`M${L - 6} ${T + H - 6}l12 -4l-12 -4l12 -4`);
    const gap = W / labels.length;
    /** 第 i 筆的橫座標。 */
    const x = (i) => L + gap * (i + 0.5);
    labels.forEach((s, i) => { body += label([x(i), T + H + 16], axis ? s.replace(` ${axis}`, '') : s, { size: SMALL }); });
    if (axis) body += label([L + W, T + H + 34], `（${axis}）`, { anchor: 'end', size: SMALL });
    if (kind === 'bar') values.forEach((v, i) => { body += rect(x(i) - gap * 0.28, y(v), gap * 0.56, T + H - y(v)); });
    else {
      // 還沒畫的點，兩邊不連線。
      const runs = values.reduce((out, v, i) => { if (v === null) out.push([]); else out.at(-1).push(`${r1(x(i))},${r1(y(v))}`); return out; }, [[]]);
      for (const run of runs) if (run.length > 1) body += `<polyline class="f-line" points="${run.join(' ')}"/>`;
      values.forEach((v, i) => { if (v !== null) body += circle([x(i), y(v)], 4.5, 'f-dot'); });
    }
    return { w: 330, h: axis ? 260 : 245, body };
  },
  /** 方格圖；`cells` 為塗色格 `[欄, 列]`（左上為 0, 0），`axis` 為對稱軸 `{ x }` 或 `{ y }`（格線位置），`marks` 為格子內的字，`size` 為格子邊長的上限。 */
  grid({ cols, rows, cells = [], axis = null, marks = [], plain = false, size = 34 }) {
    const s = Math.max(Math.min(size, 290 / cols), (rows === 1 ? 60 : 0));
    let body = '';
    for (const [x, y] of cells) body += rect(12 + x * s, 12 + y * s, s, s);
    if (!plain) {
      for (let i = 0; i <= cols; i++) body += line([12 + i * s, 12], [12 + i * s, 12 + rows * s], 'f-thin');
      for (let i = 0; i <= rows; i++) body += line([12, 12 + i * s], [12 + cols * s, 12 + i * s], 'f-thin');
    }
    for (const m of marks) body += label([12 + (m.at[0] + 0.5) * s, 12 + (m.at[1] + 0.5) * s], m.text);
    if (axis?.x !== undefined) body += line([12 + axis.x * s, 4], [12 + axis.x * s, 20 + rows * s], 'f-dash');
    if (axis?.y !== undefined) body += line([4, 12 + axis.y * s], [20 + cols * s, 12 + axis.y * s], 'f-dash');
    return { w: r1(cols * s + 24), h: r1(rows * s + 24), body };
  },
  /** 扇形或圓；`degree` 為圓心角（360 為整個圓），`radius`、`angle` 為標示文字（`rest` 標在扇形以外的部分），`whole` 以虛線畫出其餘的圓，`parts` 畫等分線，`diameter` 標直徑。 */
  sector({ degree, radius = '', angle = '', rest = '', whole = false, parts = 0, diameter = '' }) {
    const c = [115, 110];
    const R = 90;
    let body = '';
    if (whole) body += circle(c, R, 'f-dash');
    if (degree === 360) body += circle(c, R, 'f-fill');
    else body += path(`${arc(c, R, 0, degree)}L115 110Z`, 'f-fill');
    for (let i = 0; i < parts; i++) body += line(c, at(c, R, (360 / parts) * i), 'f-thin');
    if (diameter) body += line(at(c, R, 180), at(c, R, 0)) + label([115, 96], diameter);
    if (radius) body += (degree === 360 ? line(c, at(c, R, 0)) : '') + label([160, 126], radius);
    body += circle(c, 3.5, 'f-dot');
    if (angle) body += path(arc(c, 20, 0, degree), 'f-mark') + label(at(c, 46, degree / 2), angle);
    if (rest) body += label(at(c, 50, (degree + 360) / 2), rest);
    return { w: 230, h: 220, body };
  },
  /** 數線；`ticks` 為等分數，`labels` 為 `[第幾格, 文字]`，`marks` 為箭頭指的位置 `[第幾格, 名稱]`。 */
  numberline({ ticks, labels, marks = [], bold = 1 }) {
    const [L, W, Y] = [24, 280, 56];
    /** 第 i 格的橫座標。 */
    const x = (i) => L + (W * i) / ticks;
    let body = line([L - 10, Y], [L + W + 12, Y]) + path(`M${L + W + 6} ${Y - 5}l8 5l-8 5`);
    for (let i = 0; i <= ticks; i++) body += line([x(i), Y - (i % bold ? 5 : 9)], [x(i), Y + (i % bold ? 5 : 9)], i % bold ? 'f-thin' : 'f-line');
    for (const [i, s] of labels) body += label([x(i), Y + 23], s);
    for (const [i, s] of marks) body += label([x(i), Y - 40], s) + path(`M${r1(x(i))} ${Y - 30}v17m-5 -6l5 6l5 -6`, 'f-mark');
    return { w: 330, h: 90, body };
  },
  /** 分數圖：`wholes` 條相同的長條，各分成 `parts` 份，從左到右共塗 `filled` 份。 */
  strips({ wholes, parts, filled }) {
    let body = '';
    for (let j = 0; j < wholes; j++) for (let i = 0; i < parts; i++) body += rect(12 + (260 / parts) * i, 12 + j * 44, 260 / parts, 32, j * parts + i < filled ? 'f-fill' : 'f-line');
    return { w: 284, h: 12 + wholes * 44, body };
  },
  /** 表格；第一列為標題列。 */
  table({ rows }) {
    const n = rows[0].length;
    const first = Math.max(...rows.map((r) => String(r[0]).length)) * 16 + 14;
    const cw = Math.max(44, Math.min(140, (340 - first) / (n - 1)));
    const w = first + cw * (n - 1);
    let body = rect(2, 2, w, 32);
    rows.forEach((r, j) => r.forEach((s, i) => { body += label([2 + (i ? first + cw * (i - 0.5) : first / 2), 18 + j * 32], s, { size: SMALL }); }));
    for (let j = 0; j <= rows.length; j++) body += line([2, 2 + j * 32], [2 + w, 2 + j * 32], 'f-thin');
    for (let i = 0; i <= n; i++) { const x = 2 + (i ? first + cw * (i - 1) : 0); body += line([x, 2], [x, 2 + rows.length * 32], 'f-thin'); }
    return { w: r1(w + 4), h: rows.length * 32 + 4, body };
  },
  /**
   * 斜角透視的柱體：`profile` 為正面的多邊形（實際長度，逆時針，向上為正），往右後方伸出 `depth`；
   * `edges[i]` 標正面第 i 邊，`depthLabel` 標右下方往後的邊；`water` 為水深（只用於長方形正面），`waterLabel` 標水深。
   */
  extrude({ profile, depth, edges = [], depthLabel = '', water = 0, waterLabel = '' }) {
    const xs = profile.map((p) => p[0]);
    const ys = profile.map((p) => p[1]);
    const [w, h] = [Math.max(...xs), Math.max(...ys)];
    // 往後的邊畫成實際長度的 0.55 倍、斜 40 度；左邊留 78、右邊留 66 寫字，總寬不超過 330。
    const [ex, ey] = [0.55 * Math.cos(40 * RAD), 0.55 * Math.sin(40 * RAD)];
    const k = Math.min(186 / (w + depth * ex), 180 / (h + depth * ey));
    const [dx, dy] = [depth * ex * k, depth * ey * k];
    /** 正面座標換成畫面座標。 */
    const map = ([x, y]) => [78 + x * k, 14 + dy + (h - y) * k];
    /** 往後平移到背面。 */
    const back = ([x, y]) => [x + dx, y - dy];
    const ps = profile.map(map);
    let body = '';
    ps.forEach((p, i) => {
      const q = ps[(i + 1) % ps.length];
      // 朝右或朝上的面看得到。
      const seen = (q[1] - p[1]) * -dx + (q[0] - p[0]) * -dy > 0.01;
      if (seen) body += poly([p, q, back(q), back(p)], 'f-fill2');
    });
    body += poly(ps);
    if (water) body += poly([[0, 0], [w, 0], [w, water], [0, water]].map(map), 'f-fill2') + (waterLabel ? label([map([w / 2, 0])[0], map([0, water / 2])[1]], waterLabel) : '');
    edges.forEach((t, i) => {
      if (!t) return;
      const [a, b] = [ps[i], ps[(i + 1) % ps.length]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      // 朝右或朝上的邊，外側是側面，字寫在正面裡；斜邊的字寫在側面上，正面才不會太擠。
      const slant = Math.abs(n[0]) > 0.1 && Math.abs(n[1]) > 0.1;
      const side = !slant && (n[0] > 0.3 || n[1] < -0.3) ? -1 : 1;
      body += label([(a[0] + b[0]) / 2 + side * n[0] * 10, (a[1] + b[1]) / 2 + side * n[1] * 15], t, { anchor: side * n[0] > 0.3 ? 'start' : side * n[0] < -0.3 ? 'end' : 'middle' });
    });
    if (depthLabel) {
      const p = ps[profile.findIndex(([x, y]) => x === w && y === Math.min(...profile.filter((v) => v[0] === w).map((v) => v[1])))];
      body += label([p[0] + dx / 2 + 8, p[1] - dy / 2 + 10], depthLabel, { anchor: 'start' });
    }
    return { w: r1(78 + w * k + dx + 66), h: r1(dy + h * k + 44), body };
  },
  /** 小正方體堆成的立體；`heights[列][行]` 為每一格疊幾個，第 0 列在最後面。 */
  cubes({ heights }) {
    const [rows, cols, top] = [heights.length, heights[0].length, Math.max(...heights.flat())];
    const s = Math.min(38, 220 / (cols + rows * 0.45), 190 / (top + rows * 0.4));
    const [dx, dy] = [s * 0.45, s * 0.4];
    const w = Math.max(180, cols * s + rows * dx + 24);
    const x0 = (w - cols * s - rows * dx) / 2;
    let body = '';
    heights.forEach((row, r) => row.forEach((n, c) => {
      for (let z = 0; z < n; z++) {
        const x = x0 + c * s + (rows - 1 - r) * dx;
        const y = 12 + rows * dy + (top - z - 1) * s - (rows - 1 - r) * dy;
        body += poly([[x, y], [x + s, y], [x + s + dx, y - dy], [x + dx, y - dy]], 'f-fill2') + poly([[x + s, y], [x + s + dx, y - dy], [x + s + dx, y - dy + s], [x + s, y + s]], 'f-fill2') + rect(x, y, s, s);
      }
    }));
    return { w: r1(w), h: r1(top * s + rows * dy + 24), body };
  },
  /** 直立的圓柱；`radius`、`diameter`、`height` 為標示文字。 */
  cylinder({ radius = '', diameter = '', height = '' }) {
    const [top, bot] = [52, 172];
    let body = path(`M30 ${top}V${bot}a75 32 0 0 0 150 0V${top}`, 'f-fill') + path(`M30 ${bot}a75 32 0 0 1 150 0`, 'f-dash') + `<ellipse class="f-fill2" cx="105" cy="${top}" rx="75" ry="32"/>`;
    if (radius) body += line([105, top], [180, top]) + circle([105, top], 3.5, 'f-dot') + label([140, top - 11], radius);
    if (diameter) body += line([30, top], [180, top]) + label([105, top - 11], diameter);
    if (height) body += label([190, (top + bot) / 2], height, { anchor: 'start' });
    return { w: 260, h: 216, body };
  },
  /** 圓形圖；`parts` 為 `[名稱, 百分率]`，從正上方順時針排列；`hide` 列出百分率寫成「？」的項目；`ticks` 加畫每 1% 的刻度。 */
  pie({ title, parts, hide = [], ticks = false }) {
    const c = [140, 138];
    const R = 104;
    let body = label([140, 16], title);
    let sum = 0;
    parts.forEach(([name, v], i) => {
      const [a, b] = [90 - (sum + v) * 3.6, 90 - sum * 3.6];
      body += path(`${arc(c, R, a, b)}L${c[0]} ${c[1]}Z`, i % 2 ? 'f-fill2' : 'f-fill');
      sum += v;
    });
    if (ticks) for (let i = 0; i < 100; i++) body += line(at(c, R, 90 - i * 3.6), at(c, R - (i % 5 ? 5 : 10), 90 - i * 3.6), 'f-thin');
    sum = 0;
    parts.forEach(([name, v], i) => {
      const p = at(c, R * (v < 12 ? 0.72 : 0.6), 90 - (sum + v / 2) * 3.6);
      body += label([p[0], p[1] - 9], name) + label([p[0], p[1] + 10], hide.includes(i) ? '？' : `${v}%`);
      sum += v;
    });
    return { w: 280, h: 250, body };
  },
  /** 立體圖形：`prism`、`pyramid`（`sides` 為底面邊數）、`cylinder`、`cone`、`sphere`；看不到的邊畫虛線。 */
  solid({ kind, sides = 4 }) {
    const [cx, top, bot] = [110, 45, 165];
    /** 底面各頂點（壓扁成俯視的橢圓）。 */
    const ring = (y) => Array.from({ length: sides }, (_, i) => { const a = 200 + (360 / sides) * i; return [cx + 72 * Math.cos(a * RAD), y - 24 * Math.sin(a * RAD)]; });
    let body = '';
    if (kind === 'sphere') body = circle([cx, 105], 75, 'f-fill') + path('M35 105a75 20 0 0 0 150 0') + path('M35 105a75 20 0 0 1 150 0', 'f-dash');
    else if (kind === 'cylinder') body = path(`M50 ${top}V${bot}a60 18 0 0 0 120 0V${top}`, 'f-fill') + path(`M50 ${bot}a60 18 0 0 1 120 0`, 'f-dash') + `<ellipse class="f-fill" cx="${cx}" cy="${top}" rx="60" ry="18"/>`;
    else if (kind === 'cone') body = path(`M50 ${bot}L${cx} 25L170 ${bot}a60 18 0 0 1 -120 0`, 'f-fill') + path(`M50 ${bot}a60 18 0 0 1 120 0`, 'f-dash');
    else {
      const b = ring(bot);
      const t = kind === 'prism' ? ring(top) : b.map(() => [cx, 25]);
      const xs = b.map((p) => p[0]);
      const [lo, hi] = [xs.indexOf(Math.min(...xs)), xs.indexOf(Math.max(...xs))];
      const slope = (b[hi][1] - b[lo][1]) / (b[hi][0] - b[lo][0]);
      /** 底面頂點是否在看不到的後方。 */
      const hidden = (i) => i !== lo && i !== hi && b[i][1] < b[lo][1] + slope * (b[i][0] - b[lo][0]);
      b.forEach((p, i) => {
        const j = (i + 1) % sides;
        const back = hidden(i) || hidden(j) || (b[i][1] + b[j][1]) / 2 < b[lo][1] + slope * ((b[i][0] + b[j][0]) / 2 - b[lo][0]) - 0.1;
        body += line(p, b[j], back ? 'f-dash' : 'f-line') + line(p, t[i], hidden(i) ? 'f-dash' : 'f-line');
      });
      if (kind === 'prism') body += poly(t);
    }
    return { w: 220, h: 200, body };
  },
};

/**
 * 產生附圖。
 * @param {{name: string}} spec 附圖參數（`name` 為圖的種類，其他欄位為該圖的參數）。
 * @returns {string} SVG 檔內容；高度不足 80 時上下補空白。
 */
export function figureSvg(spec) {
  const { w, h, body } = FIGURES[spec.name](spec);
  const pad = Math.max(0, (80 - h) / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${r1(h + pad * 2)}">${pad ? `<g transform="translate(0 ${r1(pad)})">${body}</g>` : body}</svg>\n`;
}
