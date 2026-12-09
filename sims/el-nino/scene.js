/* 엘니뇨 단면 그림 — 「차근차근 이해하기」·「그래프로 확인하기」·「비교하기」 세 페이지가 함께 씁니다.
   그림의 모든 요소는 아래 DEFAULT의 값으로 정해지고, set()으로 바꾸면 천천히 그 값으로 바뀝니다. */
(function () {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const NORMAL = 0.5;
  const sstW = (w) => 28 + 2 * w;                                  // 서태평양 표층 수온(단순 모형)
  const sstE = (w) => 28.5 - 11 * w;                               // 동태평양 표층 수온(용승이 강할수록 낮음)
  const warmCenter = (w) => clamp(0.85 - 1.3 * w, 0.12, 0.66);     // 따뜻한 해수가 모이는 곳(0 서쪽 ~ 1 동쪽)

  const DEFAULT = {
    wind: 0, windShow: 0,      // 무역풍 세기, 보이기
    tiltS: 0, tiltT: 0,        // 해수면 기울기, 수온약층 기울기 (0 평평 ~ 0.5 평소 ~ 1)
    surf: 0,                   // 표층 해수 흐름 (+ 서쪽으로, - 동쪽으로)
    deep: 0,                   // 심층 해수의 동쪽 이동
    up: 0, upShow: 0,          // 용승 세기, 보이기
    tempShow: 0, tempW: NORMAL, // 수온 색 보이기, 수온 계산에 쓰는 바람 세기
    atm: 0, press: 0,          // 대기 순환, 기압 글자
    wx: 0, wxTag: 0,           // 구름·비·해, 날씨 글자
    cw: warmCenter(NORMAL),    // 상승 기류가 생기는 곳
    fish: 0,                   // 물고기 양
    ghost: 0,                  // 평소 모습 점선
  };

  function tempColor(T) { // 18℃(파랑) ~ 30℃(빨강)
    const k = clamp((T - 18) / 12, 0, 1);
    const stops = [[0, [56, 104, 214]], [0.35, [64, 170, 210]], [0.6, [250, 205, 90]], [0.8, [246, 140, 60]], [1, [222, 62, 50]]];
    let i = 0; while (i < stops.length - 2 && k > stops[i + 1][0]) i++;
    const [a, ca] = stops[i], [b, cb] = stops[i + 1], m = (k - a) / (b - a);
    return `rgb(${ca.map((c, j) => Math.round(lerp(c, cb[j], m))).join(',')})`;
  }

  /* 선택 설정 (그래프 페이지용, 없으면 ①·② 페이지와 같은 그림)
     openEast: 오른쪽 육지 없이 바다가 이어짐 / warmAt(w): 🔥 위치(0~1) / sst(u, w): 표층 수온 / split: 상승 기류가 이 값보다 동쪽이면 순환이 둘로 갈라짐 */
  function create(cv, { speed = 3.5, onFrame, overlay, openEast = false, warmAt = warmCenter, sst = null, split = 0.45 } = {}) {
    const ctx = cv.getContext('2d');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const s = { ...DEFAULT }, tgt = { ...DEFAULT };
    let focus = [], W = 0, H = 0, t = 0, windPhase = 0;

    const flow = Array.from({ length: 46 }, () => ({ u: Math.random(), r: Math.random() * 0.8 + 0.1 }));
    const deepP = Array.from({ length: 34 }, () => ({ u: Math.random() * 0.85 + 0.05, r: Math.random() }));
    const nutr = Array.from({ length: 26 }, () => ({ u: 0.8 + Math.random() * 0.15, k: Math.random() }));
    const fishes = Array.from({ length: 7 }, (_, i) => ({ u: 0.78 + Math.random() * 0.15, d: 0.25 + Math.random() * 0.5, s: (i % 2 ? 1 : -1) * (0.008 + Math.random() * 0.01) }));

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = cv.clientWidth;
      H = Math.round(W * (W < 600 ? 0.78 : 0.56));
      cv.style.height = H + 'px';
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', resize);

    /* 좌표 */
    const X = (u) => W * 0.06 + u * W * (openEast ? 0.94 : 0.88);
    const seaY = () => H * 0.52;
    const floorY = () => H * 0.98;
    const surfY = (u, k = s.tiltS) => seaY() - H * 0.12 * k * (0.5 - u) * 2;
    const thermoY = (u, k = s.tiltT) => seaY() + H * 0.19 + H * 0.1 * k * (0.5 - u) * 2;
    const fs = (px) => Math.max(11, Math.round(px * (W / 900)));

    /* 그리기 도구 */
    function arrow(x1, y1, x2, y2, width, color, head = width * 2.4) {
      const a = Math.atan2(y2 - y1, x2 - x1);
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2 - Math.cos(a) * head * 0.8, y2 - Math.sin(a) * head * 0.8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - Math.cos(a - 0.5) * head, y2 - Math.sin(a - 0.5) * head);
      ctx.lineTo(x2 - Math.cos(a + 0.5) * head, y2 - Math.sin(a + 0.5) * head);
      ctx.closePath(); ctx.fill();
    }
    function roundRect(x, y, w, h, r) {
      ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }
    function label(text, x, y, { size = 15, color = '#18233f', bg = 'rgba(255,255,255,.88)', bold = 800 } = {}) {
      ctx.font = `${bold} ${fs(size)}px 'Pretendard Variable', 'Malgun Gothic', sans-serif`;
      const pw = ctx.measureText(text).width + fs(size) * 0.9, ph = fs(size) * 1.6;
      const x0 = clamp(x - pw / 2, 4, W - pw - 4);
      if (bg) { ctx.fillStyle = bg; roundRect(x0, y - ph / 2, pw, ph, ph / 2); ctx.fill(); }
      ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x0 + pw / 2, y + 1);
    }
    function cloud(cx, cy, r, dark) {
      ctx.fillStyle = dark ? '#c9d0dc' : '#ffffff';
      [[0, 0, 1], [-0.9, 0.25, 0.7], [0.9, 0.25, 0.75], [-0.4, -0.45, 0.72], [0.45, -0.4, 0.68], [0, 0.35, 0.8]].forEach(([dx, dy, k]) => {
        ctx.beginPath(); ctx.arc(cx + dx * r, cy + dy * r, k * r, 0, Math.PI * 2); ctx.fill();
      });
    }
    const line = (fn) => { ctx.beginPath(); for (let i = 0; i <= 60; i++) ctx[i ? 'lineTo' : 'moveTo'](X(i / 60), fn(i / 60)); };

    function focusRect(name) {
      const sy = seaY();
      switch (name) {
        case 'wind': return [X(0.02), sy - H * 0.18, X(0.98), sy - H * 0.06];
        case 'surface': return [X(0) + 2, Math.min(surfY(0), surfY(1)) - 8, X(1) - 2, Math.max(thermoY(0), thermoY(1)) + 6];
        case 'deep': return [X(0) + 2, Math.min(thermoY(0), thermoY(1)) + 4, X(1) - 2, floorY() - 4];
        case 'east': return [X(0.75), surfY(1) - 10, X(1) - 2, floorY() - 4];
        case 'westTop': return [X(0) + 2, surfY(0) - 10, X(0.3), surfY(0) + H * 0.09];
        case 'eastTop': return [X(0.6), surfY(0.75) - 10, X(0.88), surfY(0.75) + H * 0.09];
        case 'sky': return [X(0) + 2, H * 0.02, X(1) - 2, sy - H * 0.02];
      }
      return null;
    }

    function draw(dt) {
      ctx.clearRect(0, 0, W, H);
      const sy = seaY(), topY = H * 0.09, botY = sy - H * 0.19;
      const cw = s.cw, two = cw > split;
      const move = reduce ? 0 : dt;

      // 하늘
      const sky = ctx.createLinearGradient(0, 0, 0, sy);
      sky.addColorStop(0, '#cfe3f7'); sky.addColorStop(1, '#eef6fd');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, sy + 10);

      // 대기 순환 (따뜻한 곳에서 상승, 반대쪽에서 하강)
      if (s.atm > 0.01) {
        // 엘니뇨 때 순환이 둘로 갈라지면, 동쪽 끝으로 가는 작은 순환은 약하게(흐리고 가늘게) 그립니다.
        const cells = two ? [[cw, 0.03, 1], [cw, 0.97, 0.3]] : [[cw, 0.95, 1]];
        ctx.save(); ctx.setLineDash([7, 7]); ctx.lineDashOffset = -t * 30;
        ctx.strokeStyle = 'rgba(24,35,63,.45)';
        cells.forEach(([r, d, k]) => {
          ctx.globalAlpha = s.atm * k; ctx.lineWidth = k < 1 ? 1.3 : 2;
          ctx.beginPath(); ctx.moveTo(X(r), botY); ctx.lineTo(X(r), topY); ctx.lineTo(X(d), topY); ctx.lineTo(X(d), botY); ctx.stroke();
        });
        ctx.restore();
        cells.forEach(([r, d, k]) => {
          const dir = Math.sign(X(d) - X(r)), lw = k < 1 ? 1.4 : 2.5, hd = k < 1 ? 7 : 10;
          ctx.globalAlpha = s.atm;
          arrow(X(r), botY + 10, X(r), topY + H * 0.08, 2.5, 'rgba(24,35,63,.6)', 10);
          ctx.globalAlpha = s.atm * k;
          arrow(X(r) + dir * W * 0.05, topY, X(r) + dir * W * 0.12, topY, lw, 'rgba(24,35,63,.6)', hd);
          arrow(X(d), topY + H * 0.05, X(d), botY - 4, lw, 'rgba(24,35,63,.6)', hd);
        });
        ctx.globalAlpha = 1;
      }

      // 구름·비(상승 기류) / 해(하강 기류)
      if (s.wx > 0.01) {
        ctx.globalAlpha = s.wx;
        // 해는 강한 하강 기류가 있는 곳(맑고 건조한 곳)에만 그립니다.
        (two ? [0.07] : [0.9]).forEach(u => {
          ctx.fillStyle = '#f6c343'; ctx.beginPath(); ctx.arc(X(u), topY + H * 0.1, H * 0.028, 0, Math.PI * 2); ctx.fill();
        });
        const cx = X(cw), cs = H * 0.07;
        ctx.strokeStyle = 'rgba(70,110,190,.55)'; ctx.lineWidth = 1.6;
        for (let i = 0; i < 16; i++) {
          const rx = cx + (i / 15 - 0.5) * cs * 3.2, ph = ((t * 1.6 + i * 0.37) % 1);
          const ry = topY + H * 0.2 + ph * (surfY(cw) - topY - H * 0.2);
          ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 3, ry + 9); ctx.stroke();
        }
        cloud(cx, topY + H * 0.16, cs, true);
        cloud(cx + cs * 0.4, topY + H * 0.13, cs * 0.85, false);
        ctx.globalAlpha = 1;
      }

      // 무역풍 (동 → 서)
      if (s.windShow > 0.01) {
        const ay = sy - H * 0.135, len = W * (0.06 + 0.13 * s.wind), aw = 3 + 8 * s.wind;
        windPhase = (windPhase + (reduce ? 0 : dt * (0.08 + 0.22 * s.wind))) % 1; // 위치를 누적해서 세기가 바뀌어도 튀지 않음
        const p = windPhase;
        for (let i = 0; i < 3; i++) {
          const f = (i / 3 + p) % 1, edge = Math.min(1, f / 0.12, (1 - f) / 0.12);
          ctx.globalAlpha = s.windShow * edge * (0.35 + 0.65 * clamp(s.wind / 0.6, 0, 1));
          const head = X(0.9 - f * 0.82);
          arrow(head + len, ay, head, ay, aw, '#e8553e');
        }
        ctx.globalAlpha = s.windShow;
        label(`무역풍 ${s.wind < 0.3 ? '약함' : s.wind > 0.7 ? '강함' : '보통'}`, X(0.5), ay + H * 0.048, { color: '#c2412d', size: 14 });
        ctx.globalAlpha = 1;
      }

      // 바다: 심층 해수
      const deepG = ctx.createLinearGradient(0, sy, 0, floorY());
      deepG.addColorStop(0, '#2b4f9c'); deepG.addColorStop(1, '#16244a');
      ctx.fillStyle = deepG;
      line(u => surfY(u)); ctx.lineTo(X(1), floorY()); ctx.lineTo(X(0), floorY()); ctx.closePath(); ctx.fill();

      // 바다: 표층 해수층 (수온 색은 tempShow만큼 겹쳐 칠함)
      const layer = () => {
        ctx.beginPath(); ctx.moveTo(X(0), surfY(0));
        for (let i = 0; i <= 60; i++) ctx.lineTo(X(i / 60), surfY(i / 60));
        for (let i = 60; i >= 0; i--) ctx.lineTo(X(i / 60), thermoY(i / 60));
        ctx.closePath();
      };
      ctx.fillStyle = '#4f8fdc'; layer(); ctx.fill();
      if (s.tempShow > 0.01) {
        const wc = warmAt(s.tempW), g = ctx.createLinearGradient(X(0), 0, X(1), 0);
        for (let i = 0; i <= 8; i++) {
          const u = i / 8;
          g.addColorStop(u, tempColor(sst ? sst(u, s.tempW) : lerp(sstW(s.tempW), sstE(s.tempW), u) + 0.9 * Math.exp(-((u - wc) ** 2) / 0.03)));
        }
        ctx.globalAlpha = s.tempShow; ctx.fillStyle = g; layer(); ctx.fill();
        // 가장 따뜻한 곳: 진한 빨간 덩어리로 표시 (바람이 약해지면 동쪽으로 옮겨 감)
        const gy = lerp(surfY(wc), thermoY(wc), 0.35), rx = W * 0.15;
        const glow = ctx.createRadialGradient(X(wc), gy, 0, X(wc), gy, rx);
        glow.addColorStop(0, 'rgba(130,0,15,.95)'); glow.addColorStop(0.5, 'rgba(170,10,20,.6)'); glow.addColorStop(1, 'rgba(200,30,30,0)');
        ctx.save(); layer(); ctx.clip();
        ctx.translate(X(wc), gy); ctx.scale(1, 0.55); ctx.translate(-X(wc), -gy);
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(X(wc), gy, rx, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1.5; line(u => thermoY(u)); ctx.stroke();

      // 표층 해수의 흐름
      const fa = clamp(Math.abs(s.surf) * 30, 0, 1);
      flow.forEach(p => {
        p.u -= s.surf * move * 2; if (p.u < 0.02) p.u = 0.98; if (p.u > 0.98) p.u = 0.02;
        if (fa < 0.02) return;
        const y = lerp(surfY(p.u) + 5, thermoY(p.u) - 4, p.r * 0.6);
        ctx.fillStyle = `rgba(255,255,255,${0.75 * fa})`;
        ctx.beginPath(); ctx.ellipse(X(p.u), y, 4 + Math.abs(s.surf) * 200, 1.6, 0, 0, Math.PI * 2); ctx.fill();
      });

      // 심층 해수의 동쪽 이동
      if (s.deep > 0.01) {
        ctx.globalAlpha = s.deep;
        deepP.forEach(p => {
          p.u += s.deep * move * 0.05; if (p.u > 0.9) p.u = 0.05;
          const y = lerp(thermoY(p.u) + H * 0.04, floorY() - H * 0.05, p.r);
          ctx.fillStyle = 'rgba(170,200,255,.6)';
          ctx.beginPath(); ctx.ellipse(X(p.u), y, 7, 1.6, 0, 0, Math.PI * 2); ctx.fill();
        });
        const ym = lerp(thermoY(0.42), floorY(), 0.38);
        arrow(X(0.22), ym, X(0.62), ym, 4 + 3 * s.deep, 'rgba(160,195,255,.9)', 16);
        ctx.globalAlpha = 1;
      }

      // 용승 (동태평양 연안에서 찬 해수가 올라옴)
      if (s.upShow > 0.01 && s.up > 0.03) {
        ctx.globalAlpha = s.upShow;
        [0.84, 0.9, 0.96].forEach(u => {
          arrow(X(u), thermoY(u) + H * 0.13, X(u), surfY(u) + H * 0.03, 2 + 4 * s.up, `rgba(140,220,255,${0.25 + 0.7 * s.up})`, 9 + 6 * s.up);
        });
        nutr.forEach(p => {
          p.k += (0.004 + 0.012 * s.up) * move * 60; if (p.k > 1) { p.k = 0; p.u = 0.8 + Math.random() * 0.16; }
          if ((p.u * 997 % 1) > s.up + 0.05) return;
          ctx.fillStyle = 'rgba(120,230,150,.85)';
          ctx.beginPath(); ctx.arc(X(p.u), lerp(floorY() - H * 0.05, surfY(p.u) + 6, p.k), 2.2, 0, Math.PI * 2); ctx.fill();
        });
        ctx.globalAlpha = 1;
      }

      // 물고기
      fishes.slice(0, Math.round(7 * s.fish)).forEach(f => {
        f.u += f.s * move * 0.6; if (f.u > 0.95 || f.u < 0.74) f.s *= -1;
        const x = X(f.u), y = lerp(surfY(f.u) + 10, thermoY(f.u) + H * 0.05, f.d), d = Math.sign(f.s), r = Math.max(5, W / 100);
        ctx.fillStyle = '#ffd25e';
        ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(x - d * r * 0.8, y); ctx.lineTo(x - d * r * 1.6, y - r * 0.5); ctx.lineTo(x - d * r * 1.6, y + r * 0.5); ctx.closePath(); ctx.fill();
      });

      // 평소 모습 (점선)
      if (s.ghost > 0.01 && (Math.abs(s.tiltS - NORMAL) > 0.04 || Math.abs(s.tiltT - NORMAL) > 0.04)) {
        ctx.save(); ctx.globalAlpha = s.ghost; ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(24,35,63,.75)'; line(u => surfY(u, NORMAL)); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.9)'; line(u => thermoY(u, NORMAL)); ctx.stroke();
        ctx.restore();
        ctx.globalAlpha = s.ghost;
        label('점선 = 평소', X(0.5), thermoY(0.5, NORMAL) + H * 0.045, { size: 12, bg: 'rgba(24,35,63,.7)', color: '#fff', bold: 700 });
        ctx.globalAlpha = 1;
      }

      // 땅 (왼쪽 인도네시아, 오른쪽 남아메리카)
      ctx.fillStyle = '#8bbf6a';
      ctx.beginPath(); ctx.moveTo(0, sy - H * 0.04); ctx.quadraticCurveTo(X(0) * 0.6, sy - H * 0.075, X(0) + 3, surfY(0) + 2);
      ctx.lineTo(X(0) + 3, floorY()); ctx.lineTo(0, floorY()); ctx.closePath(); ctx.fill();
      if (!openEast) {
      ctx.fillStyle = '#9a8a6e';
      ctx.beginPath(); ctx.moveTo(X(1) - 3, surfY(1) + 2); ctx.lineTo(X(1) + W * 0.015, sy - H * 0.2); ctx.lineTo(X(1) + W * 0.035, sy - H * 0.26);
      ctx.lineTo(W, sy - H * 0.18); ctx.lineTo(W, floorY()); ctx.lineTo(X(1) - 3, floorY()); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#5c6b80'; ctx.fillRect(0, floorY(), W, H - floorY());

      // 글자
      label('서태평양', X(0.08), H * 0.045, { size: 15 });
      label('동태평양', X(0.92), H * 0.045, { size: 15 });
      if (s.press > 0.01) {
        ctx.globalAlpha = s.press;
        // 저기압은 상승 기류가 생기는 바로 그 자리에, 고기압은 강한 하강 기류가 있는 쪽에 씁니다.
        const tag = s.wxTag > 0.5;
        label('저기압' + (tag ? (two ? ' · 🌧️ 홍수' : ' · 🌧️ 비 많음') : ''), X(clamp(cw, 0.14, 0.84)), sy - H * 0.23, { size: 13, color: '#c2412d' });
        ctx.globalAlpha = s.press * clamp(Math.abs(cw - split) / 0.1, 0, 1);
        label('고기압' + (tag ? (two ? ' · ☀️ 가뭄' : ' · ☀️ 건조') : ''), X(cw < split ? 0.84 : 0.14), sy - H * 0.23, { size: 13, color: '#2449a8' });
        ctx.globalAlpha = 1;
      }
      const warm = s.tempShow > 0.5;
      const wcl = warmAt(s.tempW), lu = warm ? lerp(0.48, 0.3, clamp((wcl - 0.2) / 0.46, 0, 1)) : 0.3;
      label(warm ? '따뜻한 표층 해수' : '표층 해수', X(lu), lerp(surfY(lu), thermoY(lu), 0.62), { size: 13, bg: 'rgba(255,255,255,.75)' });
      if (s.tempShow > 0.01) {
        ctx.globalAlpha = s.tempShow;
        label('🔥 가장 따뜻한 곳', X(wcl), lerp(surfY(wcl), thermoY(wcl), 0.7), { size: 13, color: '#fff', bg: 'rgba(140,10,20,.85)' });
        ctx.globalAlpha = 1;
      }
      label(warm ? '찬 심층 해수' : '심층 해수', X(0.45), lerp(thermoY(0.45), floorY(), 0.68), { size: 13, color: '#fff', bg: 'rgba(255,255,255,.14)' });
      if (s.tempShow > 0.01) {
        ctx.globalAlpha = s.tempShow;
        label(`🌡️ ${Math.round(sst ? sst(0.14, s.tempW) : sstW(s.tempW))}℃`, X(0.14), surfY(0.14) + H * 0.045, { size: 13 });
        label(`🌡️ ${Math.round(sst ? sst(0.74, s.tempW) : sstE(s.tempW))}℃`, X(0.74), surfY(0.74) + H * 0.045, { size: 13 });
        ctx.globalAlpha = 1;
      }
      if (s.upShow > 0.01) {
        ctx.globalAlpha = s.upShow;
        const up = s.up;
        label(up > 0.15 ? `용승 ${up > 0.7 ? '강함' : up > 0.35 ? '활발' : '약함'}` : '용승 거의 없음', X(0.87), Math.min(thermoY(0.87) + H * 0.17, floorY() - H * 0.05), { size: 13, color: up > 0.15 ? '#0f5e8c' : '#7c87a3' });
        ctx.globalAlpha = 1;
      }

      // 페이지가 그림 위에 더 그릴 것 (예: 📍 같은 곳 표시)
      if (overlay) overlay({ ctx, W, H, X, surfY, thermoY, floorY, seaY, t, s, label });

      // 지금 볼 곳 강조
      if (focus.length) {
        const a = 0.55 + 0.45 * Math.sin(t * 4);
        ctx.save(); ctx.setLineDash([10, 6]); ctx.lineDashOffset = -t * 25; ctx.lineWidth = 3.5;
        ctx.strokeStyle = `rgba(255,186,0,${a})`;
        focus.forEach(n => { const r = focusRect(n); if (r) { roundRect(r[0], r[1], r[2] - r[0], r[3] - r[1], 12); ctx.stroke(); } });
        ctx.restore();
      }
    }

    let prev = performance.now();
    function loop(now) {
      const dt = Math.min(0.05, (now - prev) / 1000); prev = now; t += dt;
      const k = Math.min(1, dt * speed);
      for (const key in tgt) {
        s[key] += (tgt[key] - s[key]) * k;
        if (Math.abs(tgt[key] - s[key]) < 1e-4) s[key] = tgt[key];
      }
      draw(dt);
      if (onFrame) onFrame(s);
      requestAnimationFrame(loop);
    }
    resize();
    requestAnimationFrame(loop);

    return {
      state: s,
      set(next, instant) { Object.assign(tgt, next); if (instant) Object.assign(s, tgt); },
      focus(list) { focus = list || []; },
    };
  }

  window.ElNino = { create, sstW, sstE, warmCenter, DEFAULT, NORMAL };
})();
