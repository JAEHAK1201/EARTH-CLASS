/* 재학쌤의 독한 지구과학 공부방: 화면 그리기와 동작
 *
 * 관리자로 로그인하면 "편집 모드"가 켜집니다.
 * 편집 모드에서는 학생이 보는 화면 그대로, 글자를 누르면 그 자리에서 고칠 수 있습니다.
 */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KIND_LABEL = { link: '시뮬레이션', file: '자료', quiz: '문제', qna: '질문' };
  const KIND_NAME = { link: '시뮬레이션형 (링크 카드)', file: '자료형 (파일 카드)', quiz: '문제형 (문제 풀이)' };
  const ICONS = ['🌋', '🪨', '🦴', '🌊', '☁️', '🌡️', '🌍', '🌙', '🪐', '🔭']; // 고를 수 있는 아이콘 10종
  const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];

  // 제목에서 *별표*로 감싼 부분은 형광펜으로 강조합니다.
  const plainTitle = (t) => String(t ?? '').replace(/\*/g, '');
  const titleHTML = (t) => esc(t).replace(/\*([^*]+)\*/g, '<mark class="hl">$1</mark>');
  const ph = (v, p) => (v ? esc(v) : `<span class="ph">${esc(p)}</span>`); // 비어 있으면 회색 안내 글씨

  let config, items;
  const filter = { q: '', unit: '전체', subject: '전체' };
  let currentDraw = null;   // 지금 화면을 다시 그리는 함수
  let pendingEdit = null;   // 다시 그린 뒤 곧바로 편집을 시작할 칸 (선택자)

  // Firebase 모드에서는 구글 계정이 실제로 선생님 계정이어야 관리자예요.
  const isAdmin = () => sessionStorage.getItem('esr-admin') === '1' && (!Store.fb || !!(window.FB && window.FB.isAdmin));
  const editing = () => isAdmin() && sessionStorage.getItem('esr-view') !== 'student';

  /* ---------- 공통 도구 ---------- */
  function toast(msg, ms) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms || 1800 + msg.length * 60);
  }
  const savedFlash = () => toast('저장했어요 ✓', 1100);
  function openModal(html) {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-box">${html}</div>`;
    m.hidden = false;
    m.onclick = (e) => { if (e.target === m) closeModal(); };
    return m.firstElementChild;
  }
  function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; }
  const sectionById = (id) => config.sections.find(s => s.id === id);

  /* 작은 선택창 (아이콘 고르기, 메뉴 종류 고르기) */
  function popover(anchor, html, onClick) {
    closePopover();
    const p = document.createElement('div');
    p.className = 'popover'; p.innerHTML = html;
    document.body.appendChild(p);
    const r = anchor.getBoundingClientRect();
    const left = Math.min(r.left + scrollX, scrollX + innerWidth - p.offsetWidth - 8);
    p.style.left = Math.max(8, left) + 'px';
    p.style.top = (r.bottom + scrollY + 6) + 'px';
    p.onclick = (e) => onClick(e);
    const outside = (e) => { if (!p.contains(e.target)) closePopover(); };
    setTimeout(() => document.addEventListener('pointerdown', outside, true));
    closePopover.cur = { p, outside };
  }
  function closePopover() {
    const c = closePopover.cur; if (!c) return;
    c.p.remove(); document.removeEventListener('pointerdown', c.outside, true); closePopover.cur = null;
  }
  function pickIcon(anchor, onPick) {
    popover(anchor, `<div class="pop-title">아이콘 고르기</div><div class="icon-grid">${ICONS.map(i =>
      `<button type="button" class="icon-opt" data-icon="${i}">${i}</button>`).join('')}</div>`, (e) => {
      const b = e.target.closest('[data-icon]'); if (!b) return;
      closePopover(); onPick(b.dataset.icon);
    });
  }

  /* 그림: 파일을 고르고, 너무 크면 줄여서 저장합니다. */
  function pickImage() {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => resolve(inp.files[0] || null);
      inp.click();
    });
  }
  function resizeImage(file, max = 1000, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        const g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('그림을 읽을 수 없어요'));
      img.src = URL.createObjectURL(file);
    });
  }
  async function chooseImage(max) {
    const file = await pickImage(); if (!file) return null;
    try { return await resizeImage(file, max); } catch (err) { toast(err.message); return null; }
  }
  const safeImg = (src) => (/^data:image\/|^https?:\/\//.test(src || '') ? src : '');
  function showImage(src) {
    const box = openModal(`<img src="${esc(src)}" class="lightbox-img" alt="크게 보기"><div class="lightbox-hint">아무 곳이나 누르면 닫혀요</div>`);
    box.classList.add('lightbox');
    box.onclick = closeModal;
  }

  /* ---------- 저장 ---------- */
  function storageError(e) {
    toast(e && e.message === 'STORAGE_FULL'
      ? '저장 공간이 가득 찼어요. 그림 수를 줄여 주세요. (구글 시트 연결 후에는 넉넉해져요)'
      : '저장하지 못했어요');
  }
  async function persistItem(it) {
    try { const saved = await Store.saveItem(it); items = await Store.getItems(); savedFlash(); return saved; }
    catch (e) { items = await Store.getItems(); storageError(e); return null; }
  }
  async function updateItem(id, fn, redraw = true) {
    const it = items.find(i => i.id === id); if (!it) return;
    const copy = structuredClone(it); fn(copy);
    await persistItem(copy);
    if (redraw) rerender();
  }
  async function updateConfig(fn, redraw = true) {
    const c = structuredClone(config); fn(c);
    try { await Store.saveConfig(c); savedFlash(); } catch (e) { storageError(e); }
    config = await Store.getConfig(); applyChrome();
    if (redraw) rerender();
  }
  function rerender() {
    const y = scrollY;
    closePopover();
    if (currentDraw) currentDraw();
    scrollTo(0, y);
    runPendingEdit();
  }
  function runPendingEdit() {
    if (!pendingEdit) return;
    const el = app.querySelector(pendingEdit); pendingEdit = null;
    if (el) { el.scrollIntoView({ block: 'center' }); el.click(); }
  }

  /* ---------- 글자 바로 고치기 ----------
   * 칸을 누르면 입력창으로 바뀌고, Enter(여러 줄은 Ctrl+Enter)나 다른 곳을 누르면 저장, Esc는 취소입니다. */
  function inlineEdit(el, { value = '', multiline = false, placeholder = '', hint = '', display, onSave }) {
    if (el.classList.contains('is-editing')) return;
    el.classList.add('is-editing');
    const show = display || ((v) => ph(v, placeholder));
    const inp = document.createElement(multiline ? 'textarea' : 'input');
    inp.className = 'inline-input'; inp.value = value; inp.placeholder = placeholder;
    if (multiline) inp.rows = 1;
    el.replaceChildren(inp);
    if (hint || multiline) {
      const h = document.createElement('div');
      h.className = 'inline-hint';
      h.textContent = (hint ? hint + ' · ' : '') + (multiline ? '줄바꿈은 Enter, 저장은 Ctrl+Enter 또는 바깥 누르기' : 'Enter로 저장, Esc로 취소');
      el.appendChild(h);
    }
    const fit = () => { if (multiline) { inp.style.height = 'auto'; inp.style.height = inp.scrollHeight + 2 + 'px'; } };
    fit(); inp.addEventListener('input', fit);
    inp.focus();
    inp.setSelectionRange(inp.value.length, inp.value.length);
    let done = false;
    const finish = (save) => {
      if (done) return; done = true;
      const v = multiline ? inp.value.replace(/\s+$/, '') : inp.value.trim();
      el.classList.remove('is-editing');
      el.innerHTML = show(save ? v : value);
      if (save && v !== value) onSave(v);
    };
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      if (e.key === 'Enter' && !e.isComposing && (!multiline || e.ctrlKey || e.metaKey)) { e.preventDefault(); finish(true); }
    });
    inp.addEventListener('blur', () => finish(true));
    inp.addEventListener('click', (e) => e.stopPropagation());
  }

  /* ---------- 공통 틀 (위쪽 바, 관리자 막대) ---------- */
  async function refresh() {
    [config, items] = await Promise.all([Store.getConfig(), Store.getItems()]);
    applyChrome();
  }
  function applyChrome() {
    document.title = plainTitle(config.title);
    $('#brand-name').textContent = plainTitle(config.title);
    $('#topnav').innerHTML = config.sections.map(s => `<a href="#/s/${s.id}" data-sec="${s.id}">${esc(s.name)}</a>`).join('');
    $('#mode-note').textContent = Store.mode === 'preview' ? '미리보기 모드: 데이터가 이 브라우저에만 저장됩니다' : '';
    document.body.classList.toggle('edit-on', editing());
    document.body.classList.toggle('admin-on', isAdmin());
    let bar = $('#admin-bar');
    if (!isAdmin()) { bar?.remove(); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'admin-bar'; document.body.appendChild(bar); }
    const ed = editing();
    bar.innerHTML = `
      <span class="ab-mode">${ed ? '✏️ 편집 모드' : '👀 학생 화면'}</span>
      ${Store.mode === 'server' ? '<span id="ab-save" class="ab-save"></span>' : ''}
      <button type="button" class="ab-btn ab-main" id="ab-toggle">${ed ? '👀 학생처럼 보기' : '✏️ 다시 편집하기'}</button>
      <a class="ab-btn" href="#/admin/results">📊<span> 결과</span></a>
      <a class="ab-btn" href="#/admin/materials">📂<span> 학습지</span></a>
      <a class="ab-btn" href="#/admin/qna">💬<span> 질문</span></a>
      <a class="ab-btn" href="#/admin/settings">⚙️<span> 설정</span></a>
      <button type="button" class="ab-btn" id="ab-logout">로그아웃</button>`;
    showSaveState();
    $('#ab-toggle').onclick = () => {
      sessionStorage.setItem('esr-view', ed ? 'student' : 'edit');
      if (ed) QS = null; // 학생 화면은 학번·이름 쓰는 첫 쪽부터
      applyChrome();
      if (location.hash.startsWith('#/admin')) location.hash = '#/'; else rerender();
      toast(ed ? '학생과 똑같은 화면이에요. 풀어 봐도 결과는 저장되지 않아요.' : '글자를 누르면 바로 고칠 수 있어요');
    };
    $('#ab-logout').onclick = () => {
      sessionStorage.removeItem('esr-admin'); sessionStorage.removeItem('esr-view'); sessionStorage.removeItem('esr-qna-pw');
      QS = null;
      if (Store.fb && window.FB) window.FB.signOut(); // 같이 쓰는 기기에 선생님 계정이 남지 않게
      applyChrome();
      if (location.hash.startsWith('#/admin')) location.hash = '#/'; else rerender();
    };
  }

  /* ---------- 라우터 ---------- */
  function route() {
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    closeModal(); closePopover();
    window.onkeydown = null;
    document.querySelectorAll('#topnav a').forEach(a => a.classList.toggle('active', parts[0] === 's' && a.dataset.sec === parts[1]));
    if (parts[0] === 'qna') { const qs = config.sections.find(s => s.kind === 'qna'); document.querySelectorAll('#topnav a').forEach(a => a.classList.toggle('active', !!qs && a.dataset.sec === qs.id)); }
    if (parts[0] === 'quiz') currentDraw = () => drawQuiz(parts[1]);
    else if (parts[0] === 'qna') currentDraw = () => drawQnaBoard(parts[1], parts[2]);
    else if (parts[0] === 'admin') currentDraw = () => drawAdmin(parts[1] || 'results');
    else currentDraw = () => drawHome(parts[0] === 's' ? parts[1] : null);
    currentDraw();
    window.scrollTo(0, 0);
    runPendingEdit();
  }

  /* =====================================================
   * 첫 화면: 제목 + 메뉴 탭 + 검색·필터 + 카드
   * ===================================================== */
  function drawHome(secId) {
    const ed = editing();
    const sec = sectionById(secId) || config.sections[0];
    if (!config.units.includes(filter.unit)) filter.unit = '전체';
    if (!config.subjects.includes(filter.subject)) filter.subject = '전체';
    const count = (id) => (sectionById(id)?.kind === 'qna' ? (qnaState.boards ? qnaState.boards.length : '') : items.filter(i => i.section === id).length);

    const tabs = config.sections.map((s, n) => {
      const active = sec && s.id === sec.id;
      if (!ed) return `<button class="section-tab ${active ? 'active' : ''}" data-sec="${s.id}" role="tab"><span>${esc(s.icon)}</span>${esc(s.name)}<span class="count">${count(s.id)}</span></button>`;
      return `<div class="section-tab editing ${active ? 'active' : ''}" data-sec="${s.id}" data-n="${n}" data-st="">
          <button type="button" class="tab-icon" data-st="icon" title="아이콘 바꾸기">${esc(s.icon)}</button>
          <span class="${active ? 'editable' : ''}" data-st="${active ? 'name' : ''}">${esc(s.name)}</span><span class="count">${count(s.id)}</span>
          ${active ? `<span class="tab-tools">
            <button type="button" data-st="left" ${n === 0 ? 'disabled' : ''} title="왼쪽으로">◀</button>
            <button type="button" data-st="right" ${n === config.sections.length - 1 ? 'disabled' : ''} title="오른쪽으로">▶</button>
            <button type="button" data-st="del" title="메뉴 지우기">✕</button></span>` : ''}
        </div>`;
    }).join('') + (ed ? '<button type="button" class="section-tab add-tab" data-st="add">＋ 메뉴</button>' : '');

    app.innerHTML = `
      <section class="hero">
        <h1 class="${ed ? 'editable' : ''}" data-h="title">${titleHTML(config.title)}</h1>
        <p class="${ed ? 'editable' : ''}" data-h="subtitle">${ed ? ph(config.subtitle, '소개 문구 입력') : esc(config.subtitle)}</p>
      </section>
      <div class="section-tabs" role="tablist">${tabs}</div>
      ${!sec ? '<div class="empty">아직 메뉴가 없어요. ‘＋ 메뉴’를 눌러 만들어 보세요.</div>' : sec.kind === 'qna' ? '<div id="qna-home"></div>' : `
      <div class="toolbar">
        <label class="search"><span>🔍</span>
          <input type="search" id="q" placeholder="제목, 설명으로 검색" value="${esc(filter.q)}" aria-label="검색">
        </label>
        <select class="select" id="subject" aria-label="과목 선택">
          ${['전체', ...config.subjects].map(s => `<option ${s === filter.subject ? 'selected' : ''} value="${esc(s)}">${s === '전체' ? '전체 과목' : esc(s)}</option>`).join('')}
        </select>
      </div>
      <div class="pills" id="units" style="margin:-8px 0 20px">
        ${['전체', ...config.units].map(u => `<button class="pill ${u === filter.unit ? 'active' : ''}" data-unit="${esc(u)}">${esc(u)}</button>`).join('')}
        ${ed ? '<button type="button" class="pill edit-pill" data-h="filters">✏️ 단원·과목 고치기</button>' : ''}
      </div>
      <div class="grid" id="grid"></div>`}`;
    if (!sec) return;
    if (!ed) app.querySelectorAll('.section-tab').forEach(b => (b.onclick = () => (location.hash = `#/s/${b.dataset.sec}`)));
    if (sec.kind === 'qna') return drawQnaHome($('#qna-home'), ed);

    const drawGrid = () => {
      const q = filter.q.trim().toLowerCase();
      const list = items.filter(i => i.section === sec.id
        && (filter.unit === '전체' || i.unit === filter.unit)
        && (filter.subject === '전체' || (i.subjects || []).includes(filter.subject))
        && (!q || (i.title + ' ' + i.desc).toLowerCase().includes(q)));
      // 학습지 카드(materials/list.js)는 화면에서 고치지 않고 파일로 관리합니다.
      const cards = list.map(i => (ed && !i.fixed ? editCardHTML(i, sec) : cardHTML(i, sec))).join('');
      const add = !ed ? '' : sec.id === 'material'
        ? `<a class="card add-card drop-card" href="#/admin/materials" id="drop-card">📂 학습지 올리기<small>PDF를 여기에 끌어다 놓아도 돼요</small></a>`
        : `<button type="button" class="card add-card" data-ct="add">＋ 새 ${esc(KIND_LABEL[sec.kind])} 카드</button>`;
      $('#grid').innerHTML = (cards || add) ? cards + add
        : `<div class="empty" style="grid-column:1/-1">${items.some(i => i.section === sec.id) ? '조건에 맞는 항목이 없어요.' : '아직 올라온 항목이 없어요.'}</div>`;
      const dc = $('#drop-card');
      if (dc) dropTarget(dc, (files) => { pendingUpload = files; location.hash = '#/admin/materials'; });
    };
    drawGrid();

    $('#q').oninput = (e) => { filter.q = e.target.value; drawGrid(); };
    $('#subject').onchange = (e) => { filter.subject = e.target.value; drawGrid(); };
    $('#units').onclick = (e) => {
      const b = e.target.closest('.pill[data-unit]'); if (!b) return;
      filter.unit = b.dataset.unit;
      $('#units').querySelectorAll('.pill[data-unit]').forEach(p => p.classList.toggle('active', p === b));
      drawGrid();
    };
  }

  const qCount = (i) => (Array.isArray(i.questions) ? i.questions.length : Number(i.qcount) || 0);
  function cardHTML(i, sec) {
    let href = '', ext = false, foot = '', badge = KIND_LABEL[sec.kind];
    if (sec.kind === 'quiz') {
      href = `#/quiz/${i.id}`; foot = `문제 풀기 · ${qCount(i)}문항`;
    } else if (i.url) {
      href = i.url; ext = /^https?:\/\//i.test(i.url); // 공부방 안의 페이지는 같은 탭, 바깥 사이트는 새 탭
      foot = i.fixed ? '학습지 보기 · 저장하기' : sec.kind === 'file' ? '자료 열기' : '시뮬레이션 열기';
    } else {
      foot = '준비 중';
    }
    if (sec.kind === 'file' && i.fileType) badge = i.fileType;
    const title = href ? `<a href="${esc(href)}" ${ext ? 'target="_blank" rel="noopener"' : ''}>${esc(i.title)}</a>` : esc(i.title);
    return `
      <article class="card ${href ? '' : 'soon'}" data-kind="${sec.kind}">
        <div class="card-top"><div class="card-icon">${esc(i.icon || sec.icon)}</div><span class="badge">${esc(badge)}</span></div>
        <h3>${title}</h3>
        <p>${esc(i.desc)}</p>
        <div class="tags">${i.unit ? `<span class="tag">${esc(i.unit)}</span>` : ''}${(i.subjects || []).map(s => `<span class="tag">${esc(s)}</span>`).join('')}</div>
        <div class="card-foot"><span>${foot}</span><span>${href ? '→' : ''}</span></div>
      </article>`;
  }

  // 편집 모드 카드: 학생 카드와 같은 모양 + 바로 고치기
  function editCardHTML(i, sec) {
    const badge = sec.kind === 'file' && i.fileType ? i.fileType : KIND_LABEL[sec.kind];
    const subj = i.subjects || [];
    let foot;
    if (sec.kind === 'quiz') {
      foot = `<a class="btn small primary" href="#/quiz/${i.id}">✏️ 문제 편집하기 · ${qCount(i)}문항</a>`;
    } else {
      foot = `<div class="edit-link">
        ${sec.kind === 'file' ? `<select class="mini-select" data-ct="fileType">${['PDF', 'HWP', 'PPT', '영상', '링크', '기타'].map(t => `<option ${t === i.fileType ? 'selected' : ''}>${t}</option>`).join('')}</select>` : ''}
        <input class="mini-input" data-ct="url" value="${esc(i.url)}" placeholder="${sec.kind === 'file' ? '파일 링크 (구글 드라이브 공유 링크)' : '시뮬레이션 주소 (비우면 ‘준비 중’)'}">
      </div>`;
    }
    return `
      <article class="card editing" data-kind="${sec.kind}" data-id="${i.id}">
        <div class="card-tools">
          <button type="button" data-ct="left" title="앞으로 옮기기">◀</button>
          <button type="button" data-ct="right" title="뒤로 옮기기">▶</button>
          <button type="button" data-ct="del" class="danger" title="카드 지우기">🗑</button>
        </div>
        <div class="card-top"><button type="button" class="card-icon icon-edit" data-ct="icon" title="아이콘 바꾸기">${esc(i.icon || sec.icon)}</button><span class="badge">${esc(badge)}</span></div>
        <h3 class="editable" data-ct="title">${ph(i.title, '제목 입력')}</h3>
        <p class="editable" data-ct="desc">${ph(i.desc, '설명 입력')}</p>
        <div class="tags">
          <select class="mini-select tag-select" data-ct="unit"><option value="">단원 없음</option>${config.units.map(u => `<option ${u === i.unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>
          ${config.subjects.map(s => `<button type="button" class="tag tag-toggle ${subj.includes(s) ? 'on' : ''}" data-ct="subj" data-s="${esc(s)}">${esc(s)}</button>`).join('')}
        </div>
        <div class="card-foot">${foot}</div>
      </article>`;
  }

  /* 첫 화면 편집 동작 */
  async function homeEditClick(t) {
    const secId = (location.hash.match(/^#\/s\/([^/]+)/) || [])[1];
    const sec = sectionById(secId) || config.sections[0];
    // 제목·소개
    if (t.dataset.h === 'title') return inlineEdit(t, { value: config.title, placeholder: '사이트 이름', hint: '*별표*로 감싼 부분은 형광펜으로 강조돼요', display: titleHTML,
      onSave: (v) => updateConfig(c => (c.title = v || '독한 지구과학 공부방'), false) });
    if (t.dataset.h === 'subtitle') return inlineEdit(t, { value: config.subtitle, placeholder: '소개 문구 입력',
      onSave: (v) => updateConfig(c => (c.subtitle = v), false) });
    if (t.dataset.h === 'filters') return editFilters();

    // 메뉴 탭
    if (t.dataset.st !== undefined) {
      const op = t.dataset.st;
      if (op === 'add') {
        return popover(t, `<div class="pop-title">어떤 메뉴를 만들까요?</div>${Object.entries(KIND_NAME).map(([k, v]) =>
          `<button type="button" class="pop-item" data-kind="${k}">${v}</button>`).join('')}`, async (e) => {
          const b = e.target.closest('[data-kind]'); if (!b) return;
          closePopover();
          const id = 'sec' + Math.random().toString(36).slice(2, 7);
          const kind = b.dataset.kind;
          await updateConfig(c => c.sections.push({ id, name: '새 메뉴', icon: { link: '🔭', file: '🌍', quiz: '🪨' }[kind], kind }), false);
          pendingEdit = '.section-tab.active [data-st="name"]';
          location.hash = `#/s/${id}`; // 화면이 바뀐 뒤 route()가 이름 고치기를 시작합니다
        });
      }
      const tab = t.closest('.section-tab'); const n = Number(tab.dataset.n), s = config.sections[n];
      if (op === 'icon') return pickIcon(t, (ic) => updateConfig(c => (c.sections[n].icon = ic)));
      if (op === 'name') return inlineEdit(t, { value: s.name, placeholder: '메뉴 이름', onSave: (v) => updateConfig(c => (c.sections[n].name = v || '메뉴'), false) });
      if (op === 'left' || op === 'right') {
        const m = op === 'left' ? n - 1 : n + 1;
        return updateConfig(c => ([c.sections[n], c.sections[m]] = [c.sections[m], c.sections[n]]));
      }
      if (op === 'del') {
        const used = items.filter(i => i.section === s.id).length;
        if (used) return toast(`이 메뉴에 카드가 ${used}개 있어요. 카드를 먼저 지워 주세요.`);
        if (!confirm(`‘${s.name}’ 메뉴를 지울까요?`)) return;
        await updateConfig(c => c.sections.splice(n, 1), false);
        location.hash = '#/';
        return;
      }
      if (!tab.classList.contains('active')) location.hash = `#/s/${s.id}`;
      return;
    }

    // 카드
    if (t.dataset.ct === 'add') {
      filter.q = '';
      const it = { section: sec.id, icon: '', title: '', desc: '',
        unit: filter.unit !== '전체' ? filter.unit : '', subjects: filter.subject !== '전체' ? [filter.subject] : [],
        ...(sec.kind === 'quiz' ? { questions: [] } : { url: '', fileType: 'PDF' }) };
      const saved = await persistItem(it);
      if (saved) pendingEdit = `.card[data-id="${saved.id}"] [data-ct="title"]`;
      return rerender();
    }
    const card = t.closest('.card[data-id]'); if (!card) return;
    const id = card.dataset.id, it = items.find(i => i.id === id), op = t.dataset.ct;
    if (op === 'icon') return pickIcon(t, (ic) => updateItem(id, x => (x.icon = ic)));
    if (op === 'title') return inlineEdit(t, { value: it.title, placeholder: '제목 입력', onSave: (v) => updateItem(id, x => (x.title = v), false) });
    if (op === 'desc') return inlineEdit(t, { value: it.desc, placeholder: '설명 입력', multiline: true, onSave: (v) => updateItem(id, x => (x.desc = v), false) });
    if (op === 'subj') {
      const s = t.dataset.s; t.classList.toggle('on');
      return updateItem(id, x => { x.subjects = x.subjects || []; x.subjects = x.subjects.includes(s) ? x.subjects.filter(y => y !== s) : [...x.subjects, s]; }, false);
    }
    if (op === 'left' || op === 'right') {
      try { await Store.moveItem(id, op === 'left' ? -1 : 1); } catch (e) { storageError(e); }
      items = await Store.getItems(); return rerender();
    }
    if (op === 'del') {
      if (!confirm(`‘${it.title || '제목 없음'}’ 카드를 지울까요? 되돌릴 수 없어요.`)) return;
      try { await Store.deleteItem(id); } catch (e) { storageError(e); }
      items = await Store.getItems(); toast('지웠어요'); return rerender();
    }
  }
  function homeEditChange(t) {
    const card = t.closest('.card[data-id]'); if (!card) return;
    const id = card.dataset.id, op = t.dataset.ct;
    if (op === 'unit') return updateItem(id, x => (x.unit = t.value));
    if (op === 'fileType') return updateItem(id, x => (x.fileType = t.value));
    if (op === 'url') return updateItem(id, x => (x.url = t.value.trim()), false);
  }
  function editFilters() {
    const box = openModal(`
      <h3>단원·과목 고치기</h3>
      <p class="edit-hint" style="margin-top:-8px">한 줄에 하나씩 적어요. 카드에 붙는 태그와 위쪽 필터 버튼이 이 목록으로 만들어져요.</p>
      <div class="row">
        <div class="field"><label>단원</label><textarea class="input" id="f-units" rows="6">${esc(config.units.join('\n'))}</textarea></div>
        <div class="field"><label>과목</label><textarea class="input" id="f-subjects" rows="6">${esc(config.subjects.join('\n'))}</textarea></div>
      </div>
      <div class="modal-actions"><button class="btn" id="f-cancel">취소</button><button class="btn primary" id="f-save">저장</button></div>`);
    const lines = (v) => v.split('\n').map(s => s.trim()).filter(Boolean);
    $('#f-cancel', box).onclick = closeModal;
    $('#f-save', box).onclick = async () => {
      const units = lines($('#f-units', box).value), subjects = lines($('#f-subjects', box).value);
      closeModal();
      await updateConfig(c => { c.units = units; c.subjects = subjects; });
    };
  }

  /* =====================================================
   * 문제방
   * ===================================================== */
  const normalize = (s) => String(s ?? '').replace(/\s+/g, '').toLowerCase();
  const isCorrect = (q, a) => q.type === 'mc'
    ? Number(a) === Number(q.answer)
    : [q.answer, ...(q.accept || [])].some(x => normalize(x) && normalize(x) === normalize(a));
  const blankQ = () => ({ type: 'mc', text: '', choices: ['', '', '', '', ''], answer: 0, explain: '' });

  // 문제를 푸는 중인 상태. 편집하다가 다시 그려도 보던 페이지가 유지됩니다.
  let QS = null; // { id, page(0=첫 쪽, 1~=문제, 'result'), sid, name, answers[], result }

  // 학생에게 보이는 문제 한 개. review=true면 채점 결과(정답·오답 색)를 함께 보여줍니다.
  function questionHTML(q, n, ans, review) {
    const img = safeImg(q.image) ? `<img class="q-img zoomable" src="${esc(q.image)}" alt="${n + 1}번 문제 그림">` : '';
    const bogi = q.bogi ? `<div class="bogi"><span class="bogi-label">보기</span>${esc(q.bogi)}</div>` : '';
    let body;
    if (q.type === 'mc') {
      body = `<div class="choices">${q.choices.map((c, k) => {
        let cls = '';
        if (review) { if (k === Number(q.answer)) cls = 'correct'; else if (String(k) === String(ans)) cls = 'wrong'; }
        const cimg = safeImg(q.choiceImages?.[k]) ? `<img class="choice-img" src="${esc(q.choiceImages[k])}" alt="">` : '';
        return `<label class="choice ${cls}">
          <input type="radio" name="q${n}" value="${k}" ${String(k) === String(ans) ? 'checked' : ''} ${review ? 'disabled' : ''}>
          <span class="choice-no">${CIRCLED[k] || k + 1}</span>
          <span class="choice-body">${c ? `<span>${esc(c)}</span>` : ''}${cimg}</span></label>`;
      }).join('')}</div>`;
    } else if (review) {
      body = `<div class="short-ans ${isCorrect(q, ans) ? 'correct' : 'wrong'}">내 답: <b>${ans ? esc(ans) : '(빈칸)'}</b></div>`;
    } else {
      body = `<input class="input short-input" name="q${n}" value="${esc(ans)}" placeholder="답을 입력하세요" autocomplete="off">`;
    }
    return `<div class="q-title"><span class="q-num">${n + 1}</span><span class="q-text">${esc(q.text)}</span></div>${img}${bogi}${body}`;
  }

  // 편집 모드의 문제 한 개: 학생 화면과 같은 모양 + 바로 고치기
  function editQuestionHTML(q, n, total) {
    const img = safeImg(q.image)
      ? `<div class="img-wrap"><img class="q-img" src="${esc(q.image)}" alt=""><div class="img-tools"><button type="button" data-qe="img">🖼 바꾸기</button><button type="button" data-qe="delimg" class="danger">빼기</button></div></div>`
      : '<button type="button" class="add-slot" data-qe="img">🖼 문제 그림 넣기</button>';
    const bogi = q.bogi
      ? `<div class="bogi"><span class="bogi-label">보기</span><div class="editable" data-qe="bogi">${esc(q.bogi)}</div><button type="button" class="x-btn" data-qe="delbogi" title="보기 상자 빼기">✕</button></div>`
      : '<button type="button" class="add-slot" data-qe="addbogi">＋ &lt;보기&gt; 상자 넣기 (ㄱ·ㄴ·ㄷ)</button>';
    let body;
    if (q.type === 'mc') {
      body = `<div class="choices">${q.choices.map((c, k) => {
        const isAns = Number(q.answer) === k;
        const cimg = safeImg(q.choiceImages?.[k])
          ? `<span class="cimg-wrap"><img class="choice-img" src="${esc(q.choiceImages[k])}" alt=""><button type="button" class="x-btn" data-qe="delcimg" data-k="${k}" title="그림 빼기">✕</button></span>` : '';
        return `<div class="choice edit ${isAns ? 'is-answer' : ''}">
          <button type="button" class="ans-mark" data-qe="setans" data-k="${k}" title="정답으로 정하기">${isAns ? '✓' : ''}</button>
          <span class="choice-no">${CIRCLED[k] || k + 1}</span>
          <span class="choice-body"><span class="editable" data-qe="choice" data-k="${k}">${ph(c, '선택지 입력')}</span>${cimg}</span>
          ${isAns ? '<span class="ans-badge">정답</span>' : ''}
          <span class="choice-tools">
            <button type="button" data-qe="cimg" data-k="${k}" title="선택지에 그림 넣기">🖼</button>
            <button type="button" data-qe="delc" data-k="${k}" title="선택지 지우기" ${q.choices.length <= 2 ? 'disabled' : ''}>✕</button>
          </span></div>`;
      }).join('')}</div>
      <div class="edit-row"><button type="button" class="add-slot small" data-qe="addc">＋ 선택지 추가</button>
        <span class="edit-hint">왼쪽 동그라미를 누르면 정답으로 정해져요</span></div>`;
    } else {
      body = `<div class="short-edit">
        <input class="input short-input" disabled placeholder="학생은 여기에 답을 적어요">
        <div class="short-row"><b>정답</b><span class="editable" data-qe="answer">${ph(q.answer, '정답 입력')}</span></div>
        <div class="short-row"><b>함께 인정할 답</b><span class="editable" data-qe="accept">${ph((q.accept || []).join(', '), '쉼표로 구분 (없으면 비워 두기)')}</span></div>
        <div class="edit-hint">띄어쓰기와 대·소문자는 무시하고 채점해요</div></div>`;
    }
    return `
      <div class="q-edit-top">
        <span class="q-count">${n + 1} / ${total}</span>
        <div class="seg"><button type="button" data-qe="type" data-v="mc" class="${q.type === 'mc' ? 'on' : ''}">객관식</button><button type="button" data-qe="type" data-v="short" class="${q.type === 'short' ? 'on' : ''}">단답형</button></div>
        <span style="flex:1"></span>
        <div class="q-tools">
          <button type="button" data-qe="qleft" ${n === 0 ? 'disabled' : ''} title="앞 번호로 옮기기">◀</button>
          <button type="button" data-qe="qright" ${n === total - 1 ? 'disabled' : ''} title="뒷 번호로 옮기기">▶</button>
          <button type="button" data-qe="qdel" class="danger" title="이 문항 지우기">🗑</button>
        </div>
      </div>
      <div class="q-title"><span class="q-num">${n + 1}</span><span class="q-text editable" data-qe="text">${ph(q.text, '문제를 입력하세요')}</span></div>
      ${img}${bogi}${body}
      <div class="explain explain-edit"><b>해설</b> <span class="edit-hint">제출 후 학생에게 보여요</span>
        <div class="editable explain-text" data-qe="explain">${ph(q.explain, '해설을 입력하세요')}</div></div>`;
  }

  function drawQuiz(id) {
    const quiz = items.find(i => i.id === id);
    if (!quiz) { app.innerHTML = `<div class="empty" style="margin-top:40px">문제집을 찾을 수 없어요. <a href="#/">처음으로</a></div>`; return; }
    // 학생: 문제집을 처음 열 때 문제를 받아 옴 (Firebase)
    if (!Array.isArray(quiz.questions)) {
      app.innerHTML = '<div class="empty" style="margin-top:40px">문제를 불러오는 중…</div>';
      Store.ensureQuiz(id).then(async () => { items = await Store.getItems(); if (location.hash === '#/quiz/' + id) drawQuiz(id); })
        .catch(() => { app.innerHTML = `<div class="empty" style="margin-top:40px">문제를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요. <a href="#/">처음으로</a></div>`; });
      return;
    }
    const sec = sectionById(quiz.section);
    const qs = quiz.questions || [];
    const ed = editing();
    const DKEY = 'esr-draft-' + quiz.id;                     // 임시저장 위치 (이 기기 브라우저)
    if (!QS || QS.id !== id) {
      const me = JSON.parse(localStorage.getItem('esr-student') || '{}');
      QS = { id, page: 0, sid: me.sid || '', name: me.name || '', answers: [] };
    }
    while (QS.answers.length < qs.length) QS.answers.push('');   // 편집으로 문항 수가 바뀐 경우 맞추기
    QS.answers.length = qs.length;
    if (typeof QS.page === 'number' && QS.page > qs.length) QS.page = qs.length;
    if (ed && QS.page === 'result') QS.page = 1;

    const saveDraft = () => { if (ed) return; try { localStorage.setItem(DKEY, JSON.stringify({ ...QS, result: undefined, t: Date.now() })); } catch (e) { /* 저장 공간 부족 */ } };
    const readDraft = () => {
      try {
        const d = JSON.parse(localStorage.getItem(DKEY) || 'null');
        return d && Array.isArray(d.answers) && d.answers.length === qs.length && d.answers.some(a => a !== '') ? d : null;
      } catch (e) { return null; }
    };
    const backLink = `<a class="back" href="#/s/${quiz.section}">← ${esc(sec?.name || '목록')}</a>`;
    const header = ed ? `
      <div class="panel quiz-head">
        <button type="button" class="card-icon icon-edit" data-he="icon" title="아이콘 바꾸기" style="background:var(--quiz-soft)">${esc(quiz.icon || sec?.icon || '🪨')}</button>
        <div style="flex:1;min-width:0"><h2 class="editable" data-he="title">${ph(quiz.title, '문제집 제목')}</h2><div class="sub">${esc(quiz.unit || '')}${quiz.unit ? ' · ' : ''}${qs.length}문항</div></div>
      </div>` : `
      <div class="panel quiz-head">
        <div class="card-icon" style="background:var(--quiz-soft)">${esc(quiz.icon || sec?.icon || '✏️')}</div>
        <div><h2>${esc(quiz.title)}</h2><div class="sub">${esc(quiz.unit || '')}${quiz.unit ? ' · ' : ''}${qs.length}문항</div></div>
      </div>`;
    const go = (to) => { QS.page = to; saveDraft(); window.onkeydown = null; drawQuiz(id); window.scrollTo(0, 0); };
    const zoomWire = (root) => root.querySelectorAll('img.zoomable').forEach(im => (im.onclick = () => showImage(im.src)));

    if (QS.page === 'result') return resultPage();
    if (QS.page === 0) return ed ? editIntro() : intro();
    return questionPage();

    /* 1쪽: 학번·이름 */
    function intro() {
      if (Store.fb && !isAdmin()) return fbIntro();
      const d = readDraft();
      app.innerHTML = `
        <div class="narrow">
          <div class="page-head">${backLink}</div>
          ${header}
          ${quiz.desc ? `<p class="quiz-desc">${esc(quiz.desc)}</p>` : ''}
          <div class="panel">
            ${!qs.length ? '<div class="empty">아직 문항이 없어요.</div>' : d ? `
              <div class="notice">
                <div>📌 <b>${esc(d.name)}</b>${d.sid ? ` (${esc(d.sid)})` : ''} 학생이 풀던 기록이 있어요.
                  <span class="sub">${d.answers.filter(a => a !== '').length} / ${qs.length}문항 풀었어요</span></div>
                <div class="notice-actions">
                  <button class="btn primary" id="resume">이어서 풀기</button>
                  <button class="btn" id="fresh">처음부터 풀기</button>
                </div>
              </div>` : `
              <div class="row">
                <div class="field"><label for="sid">학번</label><input class="input" id="sid" inputmode="numeric" placeholder="예: 10203" value="${esc(QS.sid)}"></div>
                <div class="field"><label for="sname">이름</label><input class="input" id="sname" placeholder="이름" value="${esc(QS.name)}"></div>
              </div>
              <button class="btn primary wide" id="start">시작하기 →</button>`}
          </div>
        </div>`;
      if (!qs.length) return;
      if (d) {
        $('#resume').onclick = () => { Object.assign(QS, { sid: d.sid, name: d.name, answers: d.answers }); go(Math.min(Math.max(1, Number(d.page) || 1), qs.length)); };
        $('#fresh').onclick = () => { localStorage.removeItem(DKEY); QS.answers = qs.map(() => ''); intro(); };
        return;
      }
      const start = () => {
        const sid = $('#sid').value.trim(), name = $('#sname').value.trim();
        if (!sid || !name) { toast('학번과 이름을 입력해 주세요'); (sid ? $('#sname') : $('#sid')).focus(); return; }
        Object.assign(QS, { sid, name, answers: qs.map(() => '') });
        localStorage.setItem('esr-student', JSON.stringify({ sid, name }));
        go(1);
      };
      $('#start').onclick = start;
      $('#sname').onkeydown = (e) => { if (e.key === 'Enter') start(); };
    }

    /* Firebase 모드의 1쪽: 학교 계정으로 로그인하고 시작 (학번·이름은 계정에 저장된 것) */
    function fbIntro() {
      const FB = window.FB, d = readDraft();
      const p = FB.user && FB.profile;
      const mine = d && p && d.sid === p.sid ? d : null; // 다른 학생이 이 기기에서 풀던 기록은 쓰지 않음
      app.innerHTML = `
        <div class="narrow">
          <div class="page-head">${backLink}</div>
          ${header}
          ${quiz.desc ? `<p class="quiz-desc">${esc(quiz.desc)}</p>` : ''}
          <div class="panel">
            ${!qs.length ? '<div class="empty">아직 문항이 없어요.</div>' : !p ? `
              <p style="margin-top:0">문제를 풀고 제출하려면 <b>학교 구글 계정</b>으로 로그인해 주세요.</p>
              <button class="btn primary wide" id="login">🏫 학교 계정으로 로그인하고 시작하기</button>
              <p class="edit-hint" style="text-align:center;margin:10px 0 0">처음 한 번만 학번·이름을 적으면 돼요</p>` : `
              ${whoLine()}
              ${mine ? `
                <div class="notice">
                  <div>📌 풀던 기록이 있어요. <span class="sub">${mine.answers.filter(a => a !== '').length} / ${qs.length}문항 풀었어요</span></div>
                  <div class="notice-actions">
                    <button class="btn primary" id="resume">이어서 풀기</button>
                    <button class="btn" id="fresh">처음부터 풀기</button>
                  </div>
                </div>` : '<button class="btn primary wide" id="start">시작하기 →</button>'}`}
          </div>
        </div>`;
      if (!qs.length) return;
      if (!p) {
        $('#login').onclick = async (e) => {
          e.currentTarget.disabled = true;
          try { await studentLogin(); } catch (err) { if (err.message) toast(err.message); }
          fbIntro();
        };
        return;
      }
      wireWho(app, fbIntro);
      const begin = (answers, page) => { Object.assign(QS, { sid: p.sid, name: p.name, answers }); go(page); };
      if (mine) {
        $('#resume').onclick = () => begin(mine.answers, Math.min(Math.max(1, Number(mine.page) || 1), qs.length));
        $('#fresh').onclick = () => { localStorage.removeItem(DKEY); begin(qs.map(() => ''), 1); };
      } else $('#start').onclick = () => begin(qs.map(() => ''), 1);
    }

    /* 편집 모드의 1쪽 */
    function editIntro() {
      app.innerHTML = `
        <div class="narrow">
          <div class="page-head">${backLink}</div>
          ${header}
          <p class="quiz-desc editable" data-he="desc">${ph(quiz.desc, '문제집 설명 (비워 두면 학생 화면에 안 보여요)')}</p>
          <div class="panel">
            <div class="row">
              <div class="field"><label>학번</label><input class="input" disabled placeholder="예: 10203"></div>
              <div class="field"><label>이름</label><input class="input" disabled placeholder="이름"></div>
            </div>
            ${qs.length ? '<button type="button" class="btn primary wide" id="edit-start">1번 문제부터 편집하기 →</button>'
                        : '<button type="button" class="btn primary wide" data-qe="addq">＋ 첫 문항 만들기</button>'}
            <p class="edit-hint" style="text-align:center;margin:10px 0 0">학생에게는 이 자리에 학번·이름 입력칸과 ‘시작하기’ 버튼이 보여요</p>
          </div>
        </div>`;
      if (qs.length) $('#edit-start').onclick = () => go(1);
    }

    /* 2쪽~: 한 페이지에 한 문제 (학생 / 편집 모드 공통 틀) */
    function questionPage() {
      const n = QS.page - 1, q = qs[n], last = n === qs.length - 1;
      app.innerHTML = `
        <div class="narrow">
          <div class="page-head">${backLink}<span style="flex:1"></span><span class="who">${ed ? '✏️ 편집 중' : '👤 ' + esc(QS.name)}</span></div>
          <div class="progress" aria-hidden="true"><div style="width:${(n + 1) / qs.length * 100}%"></div></div>
          <div class="qnav">${qs.map((_, k) => `<button type="button" class="${k === n ? 'cur' : ''} ${!ed && QS.answers[k] !== '' ? 'done' : ''}" data-go="${k + 1}" aria-label="${k + 1}번 문제로">${k + 1}</button>`).join('')}
            ${ed ? '<button type="button" class="qnav-add" data-qe="addq" title="새 문항 추가">＋</button>' : ''}</div>
          <div class="panel q-page ${ed ? 'editing' : ''}" id="qpanel">
            ${ed ? editQuestionHTML(q, n, qs.length) : `<div class="q-count">${n + 1} / ${qs.length}</div>${questionHTML(q, n, QS.answers[n], false)}`}
          </div>
          <div class="q-buttons">
            <button type="button" class="btn" id="prev">← ${n === 0 ? '처음 화면' : '이전'}</button>
            ${!last ? '<button type="button" class="btn primary" id="next">다음 →</button>'
              : ed ? '<button type="button" class="btn primary" data-qe="addq">＋ 다음 문항 추가</button>'
              : '<button type="button" class="btn primary" id="submit">제출하기 ✓</button>'}
          </div>
          ${ed ? '' : '<p class="swipe-hint">옆으로 밀어서 넘길 수도 있어요</p>'}
        </div>`;

      const panel = $('#qpanel');
      const move = (to) => { if (to < 0 || to > qs.length) return; go(to); };
      $('#prev').onclick = () => move(QS.page - 1);
      if (!last) $('#next').onclick = () => move(QS.page + 1);
      else if (!ed) $('#submit').onclick = submit;
      app.querySelector('.qnav').onclick = (e) => { const b = e.target.closest('[data-go]'); if (b) move(Number(b.dataset.go)); };
      if (ed) return;

      const markDone = () => app.querySelector(`.qnav [data-go="${n + 1}"]`).classList.toggle('done', QS.answers[n] !== '');
      panel.onchange = (e) => { if (e.target.type === 'radio') { QS.answers[n] = e.target.value; markDone(); saveDraft(); } };
      panel.oninput = (e) => { if (e.target.classList.contains('short-input')) { QS.answers[n] = e.target.value; markDone(); saveDraft(); } };
      zoomWire(panel);

      // 휴대폰: 옆으로 밀어서 넘기기
      let sx = 0, sy = 0;
      panel.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
      panel.addEventListener('touchend', (e) => {
        const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          if (dx < 0 && !last) move(QS.page + 1);
          if (dx > 0 && n > 0) move(QS.page - 1);
        }
      });
      // PC: 키보드 화살표로 넘기기 (답 입력 중에는 제외)
      window.onkeydown = (e) => {
        if (e.target.matches('input, textarea')) return;
        if (e.key === 'ArrowRight' && !last) move(QS.page + 1);
        if (e.key === 'ArrowLeft' && n > 0) move(QS.page - 1);
      };
    }

    /* 제출 → 채점 → 마지막 페이지 */
    async function submit() {
      const blanks = QS.answers.map((a, k) => (String(a).trim() === '' ? k + 1 : 0)).filter(Boolean);
      if (blanks.length && !confirm(`아직 풀지 않은 문제가 있어요: ${blanks.join(', ')}번\n그래도 제출할까요?`)) return;
      // Firebase 모드(학생): 답안을 먼저 보내고, 그다음에 정답·해설을 받아 채점해요. (점수는 선생님 화면에서 답안으로 다시 계산)
      if (Store.fb && !isAdmin()) {
        const btn = $('#submit'); if (btn) { btn.disabled = true; btn.textContent = '제출하는 중…'; }
        try {
          const keys = await Store.submitQuiz({ quizId: quiz.id, quizTitle: quiz.title, total: qs.length,
            answers: qs.map((q, k) => String(QS.answers[k]).trim()) });
          qs.forEach((q, k) => Object.assign(q, keys[k] || {}));
        } catch (err) {
          toast(err.message || '제출하지 못했어요. 잠시 뒤 다시 해 주세요.', 6000);
          if (btn) { btn.disabled = false; btn.textContent = '제출하기 ✓'; }
          return;
        }
        const ok = qs.map((q, k) => String(QS.answers[k]).trim() !== '' && isCorrect(q, QS.answers[k]));
        QS.result = { ok, score: ok.filter(Boolean).length };
        localStorage.removeItem(DKEY);
        QS.page = 'result'; drawQuiz(id); window.scrollTo(0, 0);
        return;
      }
      const ok = qs.map((q, k) => String(QS.answers[k]).trim() !== '' && isCorrect(q, QS.answers[k]));
      QS.result = { ok, score: ok.filter(Boolean).length };
      localStorage.removeItem(DKEY);
      QS.page = 'result'; drawQuiz(id); window.scrollTo(0, 0);
      if (isAdmin() || Store.fb) return; // 선생님이 학생 화면으로 풀어 본 결과는 저장하지 않음
      try {
        await Store.submitResult({
          quizId: quiz.id, quizTitle: quiz.title, sid: QS.sid, name: QS.name, score: QS.result.score, total: qs.length,
          answers: qs.map((q, k) => (q.type === 'mc' && QS.answers[k] !== '' ? `${Number(QS.answers[k]) + 1}번` : String(QS.answers[k]).trim())),
        });
      } catch (err) { toast('결과 저장에 실패했어요. 선생님께 알려 주세요.'); }
    }

    /* 마지막 페이지: 모든 문제 + 내 답 + 정답 + 해설 */
    function resultPage() {
      const r = QS.result || { ok: qs.map(() => false), score: 0 };
      app.innerHTML = `
        <div class="narrow">
          <div class="page-head">${backLink}</div>
          ${header}
          <div class="panel score-box">
            <div class="big">${r.score} / ${qs.length}</div>
            <div style="margin-top:6px;color:var(--ink-2)">${esc(QS.name)} 학생, 수고했어요! 아래에서 정답과 해설을 확인해 보세요.</div>
            ${isAdmin() ? '<div class="edit-hint" style="margin-top:6px">선생님이 풀어 본 결과라 저장되지 않았어요</div>' : ''}
            <button type="button" class="btn primary retry" style="margin-top:14px">다시 풀기</button>
          </div>
          <div class="panel">
            ${qs.map((q, n) => `
              <div class="q review">
                ${questionHTML(q, n, QS.answers[n], true)}
                <div class="explain">
                  ${r.ok[n] ? '<b class="ok">⭕ 정답</b>' : '<b class="no">❌ 오답</b>'}
                  · 정답: <b>${q.type === 'mc' ? `<span class="choice-no">${CIRCLED[q.answer] || Number(q.answer) + 1}</span>` : esc(q.answer)}</b>
                  ${q.explain ? `<div class="explain-text">${esc(q.explain)}</div>` : ''}
                </div>
              </div>`).join('')}
          </div>
          <div class="q-buttons">
            <a class="btn" href="#/s/${quiz.section}">목록으로</a>
            <button type="button" class="btn primary retry">다시 풀기</button>
          </div>
        </div>`;
      zoomWire(app);
      app.querySelectorAll('.retry').forEach(b => (b.onclick = () => { QS.answers = qs.map(() => ''); QS.result = null; go(1); }));
    }
  }

  /* 문제방 편집 동작 */
  async function quizEditClick(t) {
    const id = QS?.id; const quiz = items.find(i => i.id === id); if (!quiz) return;
    const qs = quiz.questions || [];
    const upd = (fn, redraw = true) => updateItem(id, x => { x.questions = x.questions || []; fn(x); }, redraw);

    // 문제집 제목·설명·아이콘
    if (t.dataset.he === 'icon') return pickIcon(t, (ic) => upd(x => (x.icon = ic)));
    if (t.dataset.he === 'title') return inlineEdit(t, { value: quiz.title, placeholder: '문제집 제목', onSave: (v) => upd(x => (x.title = v), false) });
    if (t.dataset.he === 'desc') return inlineEdit(t, { value: quiz.desc, placeholder: '문제집 설명', multiline: true, onSave: (v) => upd(x => (x.desc = v), false) });

    const op = t.dataset.qe; if (!op) return;
    const n = (typeof QS.page === 'number' ? QS.page : 1) - 1, q = qs[n], k = Number(t.dataset.k);
    const Q = (x) => x.questions[n];

    if (op === 'addq') {
      const at = qs.length ? n + 1 : 0;
      await upd(x => x.questions.splice(at, 0, blankQ()), false);
      QS.page = at + 1; pendingEdit = '[data-qe="text"]';
      return rerender();
    }
    if (!q) return;
    const textOps = {
      text: { value: q.text, placeholder: '문제를 입력하세요', multiline: true },
      bogi: { value: q.bogi, placeholder: 'ㄱ. …', multiline: true },
      explain: { value: q.explain, placeholder: '해설을 입력하세요', multiline: true },
      choice: { value: q.choices?.[k], placeholder: '선택지 입력' },
      answer: { value: q.answer, placeholder: '정답 입력' },
      accept: { value: (q.accept || []).join(', '), placeholder: '쉼표로 구분 (없으면 비워 두기)' },
    };
    if (textOps[op]) {
      return inlineEdit(t, { ...textOps[op], onSave: (v) => upd(x => {
        const y = Q(x);
        if (op === 'choice') y.choices[k] = v;
        else if (op === 'accept') y.accept = v.split(',').map(s => s.trim()).filter(Boolean);
        else y[op] = v;
      }, op === 'bogi' && !v) });
    }
    switch (op) {
      case 'setans': return upd(x => (Q(x).answer = k));
      case 'addc': pendingEdit = `[data-qe="choice"][data-k="${q.choices.length}"]`; return upd(x => Q(x).choices.push(''));
      case 'delc': return upd(x => {
        const y = Q(x); y.choices.splice(k, 1); y.choiceImages?.splice(k, 1);
        if (y.answer === k || y.answer >= y.choices.length) y.answer = 0; else if (y.answer > k) y.answer--;
      });
      case 'img': case 'cimg': {
        const data = await chooseImage(op === 'img' ? 1000 : 600); if (!data) return;
        return upd(x => { if (op === 'img') Q(x).image = data; else { Q(x).choiceImages = Q(x).choiceImages || []; Q(x).choiceImages[k] = data; } });
      }
      case 'delimg': return upd(x => delete Q(x).image);
      case 'delcimg': return upd(x => (Q(x).choiceImages[k] = ''));
      case 'addbogi': pendingEdit = '[data-qe="bogi"]'; return upd(x => (Q(x).bogi = 'ㄱ. \nㄴ. \nㄷ. '));
      case 'delbogi': return upd(x => delete Q(x).bogi);
      case 'type': {
        const v = t.dataset.v; if (v === q.type) return;
        return upd(x => {
          const y = Q(x); y.type = v;
          if (v === 'mc') { y.choices = y.choices?.length ? y.choices : ['', '', '', '', '']; y.answer = 0; }
          else { y.answer = ''; y.accept = []; }
        });
      }
      case 'qleft': case 'qright': {
        const m = op === 'qleft' ? n - 1 : n + 1;
        await upd(x => ([x.questions[n], x.questions[m]] = [x.questions[m], x.questions[n]]), false);
        QS.page = m + 1; return rerender();
      }
      case 'qdel': {
        if (!confirm(`${n + 1}번 문항을 지울까요? 되돌릴 수 없어요.`)) return;
        await upd(x => x.questions.splice(n, 1), false);
        QS.page = Math.min(QS.page, qs.length - 1); return rerender();
      }
    }
  }

  /* =====================================================
   * 관리자: 로그인, 학생 결과, 설정
   * ===================================================== */
  function drawAdmin(tab) {
    if (!isAdmin()) return renderLogin();
    const tabs = { results: '📊 학생 결과', materials: '📂 학습지', qna: '💬 질문방', settings: '⚙️ 설정' };
    app.innerHTML = `
      <div class="page-head"><h2>관리자</h2><a class="btn small" href="#/">← 사이트로 돌아가기</a></div>
      <div class="admin-tabs">${Object.entries(tabs).map(([k, v]) =>
        `<a class="pill ${k === tab ? 'active' : ''}" href="#/admin/${k}" style="text-decoration:none">${v}</a>`).join('')}</div>
      <div id="admin-body"></div>`;
    if (tab === 'settings') return adminSettings();
    if (tab === 'qna') return adminQna($('#admin-body'));
    if (tab === 'materials') return adminMaterials($('#admin-body'));
    return adminResults();
  }

  function renderLogin() {
    if (Store.fb) return renderGoogleLogin();
    app.innerHTML = `
      <div class="narrow" style="max-width:420px">
        <div class="page-head"><h2>관리자 로그인</h2></div>
        <form class="panel" id="login">
          <div class="field"><label for="pw">비밀번호</label><input class="input" type="password" id="pw" autocomplete="current-password" autofocus></div>
          ${Store.mode === 'preview' ? '<p class="edit-hint" style="margin-top:-4px">미리보기 모드의 처음 비밀번호는 1234 입니다. 설정에서 바꿀 수 있어요.</p>'
            : `<p class="edit-hint" style="margin-top:-4px">구글 Apps Script 코드 맨 위에 적은 비밀번호예요. (질문방과 같아요)${QnaAPI.mode === 'mock' ? ` · 시험용 서버: ${QnaAPI.mockPassword}` : ''}</p>`}
          <button class="btn primary" style="width:100%">들어가기</button>
          <p class="edit-hint" style="margin:12px 0 0">들어가면 사이트가 편집 모드로 열려요. 글자를 누르면 바로 고칠 수 있어요.</p>
        </form>
      </div>`;
    $('#login').onsubmit = async (e) => {
      e.preventDefault();
      let ok;
      try { ok = await Store.checkAdmin($('#pw').value); }
      catch (err) { return toast('서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.'); }
      if (ok) {
        sessionStorage.setItem('esr-admin', '1'); sessionStorage.setItem('esr-view', 'edit');
        applyChrome(); location.hash = '#/';
        toast('편집 모드예요. 글자를 누르면 바로 고칠 수 있어요');
      } else { toast('비밀번호가 맞지 않아요'); $('#pw').select(); }
    };
  }

  // Firebase 모드: 선생님 구글 계정으로 로그인
  function renderGoogleLogin() {
    const FB = window.FB, u = FB.user;
    app.innerHTML = `
      <div class="narrow" style="max-width:440px">
        <div class="page-head"><h2>관리자 로그인</h2></div>
        <div class="panel">
          ${u && FB.isAdmin ? `<p>선생님 계정 <b>${esc(u.email)}</b>(으)로 로그인되어 있어요.</p>
            <button class="btn primary wide" id="g-enter">✏️ 편집 모드로 들어가기</button>`
          : `${u ? `<p class="edit-hint">지금 <b>${esc(u.email)}</b>(으)로 로그인되어 있어요. 이 계정은 관리자가 아니에요.</p>` : ''}
            <button class="btn primary wide" id="g-login">🔑 선생님 구글 계정으로 로그인</button>`}
          <p class="edit-hint" style="margin:12px 0 0">들어가면 사이트가 편집 모드로 열려요. 고친 내용은 바로 모든 학생 화면에 반영돼요.</p>
        </div>
      </div>`;
    const enter = async (btn) => {
      btn.disabled = true;
      try {
        if (!(await Store.adminSignIn())) { toast('관리자 계정이 아니에요. 선생님 계정으로 로그인해 주세요.'); return renderGoogleLogin(); }
      } catch (e) { btn.disabled = false; return toast(e.message || '로그인하지 못했어요'); }
      sessionStorage.setItem('esr-admin', '1'); sessionStorage.setItem('esr-view', 'edit');
      await refresh(); location.hash = '#/';
      toast('편집 모드예요. 글자를 누르면 바로 고칠 수 있어요');
    };
    if ($('#g-enter')) $('#g-enter').onclick = (e) => enter(e.currentTarget);
    if ($('#g-login')) $('#g-login').onclick = async (e) => {
      const btn = e.currentTarget;
      if (u && !FB.isAdmin) await FB.signOut(); // 학생 계정으로 로그인돼 있으면 바꾸기
      enter(btn);
    };
  }

  /* ---------- 학생 로그인 (질문하기·문제 제출만) ----------
   * 학교 구글 계정으로 로그인하고, 처음 한 번 학번·이름을 적어요. 성공하면 { sid, name, email } */
  async function studentLogin() {
    const FB = window.FB;
    if (!FB.user || (!FB.isSchool(FB.user.email) && !FB.isAdmin)) await FB.signIn();
    if (FB.profile) return FB.profile;
    if (FB.isAdmin && !FB.isSchool(FB.user.email)) return { sid: '선생님', name: '선생님', email: FB.user.email };
    return new Promise((resolve, reject) => {
      const box = openModal(`
        <h3>처음 한 번만 적어 주세요</h3>
        <p class="edit-hint" style="margin-top:-8px">${esc(FB.user.email)} 계정에 저장돼요. 다음부터는 묻지 않아요.</p>
        <form id="pf">
          <div class="row">
            <div class="field"><label for="p-sid">학번</label><input class="input" id="p-sid" inputmode="numeric" placeholder="예: 10203" maxlength="20"></div>
            <div class="field"><label for="p-name">이름</label><input class="input" id="p-name" placeholder="이름" maxlength="20" value="${esc(FB.user.name || '')}"></div>
          </div>
          <div class="modal-actions"><button type="button" class="btn" id="p-cancel">취소</button><button class="btn primary">저장</button></div>
        </form>`);
      $('#p-sid', box).focus();
      $('#p-cancel', box).onclick = () => { closeModal(); reject(new Error('학번과 이름을 적어야 질문하거나 제출할 수 있어요')); };
      $('#pf', box).onsubmit = async (e) => {
        e.preventDefault();
        const sid = $('#p-sid', box).value.trim(), name = $('#p-name', box).value.trim();
        if (!sid || !name) return toast('학번과 이름을 적어 주세요');
        try { const p = await FB.saveProfile({ sid, name }); closeModal(); resolve(p); }
        catch (err) { toast(err.message || '저장하지 못했어요'); }
      };
    });
  }
  // 로그인 상태 한 줄 (학생 화면)
  const whoLine = () => {
    const FB = window.FB, p = FB.profile;
    return `<div class="who-line">🏫 <b>${esc(p ? `${p.name} (${p.sid})` : FB.user.email)}</b> <span class="edit-hint">${esc(FB.user.email)}</span>
      <button type="button" class="btn small" data-who="switch">다른 계정</button></div>`;
  };
  const wireWho = (root, redraw) => root.querySelectorAll('[data-who="switch"]').forEach(b => (b.onclick = async () => {
    await window.FB.signOut(); redraw();
  }));

  function adminSettings() {
    const body = $('#admin-body');
    body.innerHTML = `
      <div class="panel">
        <h3 style="margin-top:0">단원과 과목</h3>
        <p class="edit-hint" style="margin-top:-6px">한 줄에 하나씩 적어요. 첫 화면의 필터 버튼과 카드 태그가 이 목록으로 만들어져요.</p>
        <div class="row">
          <div class="field"><label>단원</label><textarea class="input" id="c-units" rows="5">${esc(config.units.join('\n'))}</textarea></div>
          <div class="field"><label>과목</label><textarea class="input" id="c-subjects" rows="5">${esc(config.subjects.join('\n'))}</textarea></div>
        </div>
        <button class="btn primary small" id="save-filters">저장</button>
      </div>
      ${Store.mode === 'preview' ? `<div class="panel">
        <h3 style="margin-top:0">관리자 비밀번호 (미리보기 모드)</h3>
        <div class="row" style="align-items:center">
          <input class="input" id="c-pw" type="text" value="${esc(config.adminPassword)}" style="max-width:240px">
          <button class="btn small" id="save-pw" style="flex:0 0 auto">비밀번호 바꾸기</button>
        </div>
        <p class="edit-hint">구글 시트를 연결하면 비밀번호는 시트 쪽에서 관리하게 바뀌어요.</p>
      </div>
      <div class="panel">
        <h3 style="margin-top:0">처음 상태로 되돌리기</h3>
        <p class="edit-hint" style="margin-top:-6px">모든 카드·문제·설정·학생 결과가 지워지고 처음 예시로 돌아가요.</p>
        <button class="btn small danger" id="reset">모든 데이터 예시로 되돌리기</button>
      </div>` : ''}
      ${Store.fb ? `<div class="panel">
        <h3 style="margin-top:0">예전 질문방·결과 가져오기</h3>
        <p class="edit-hint" style="margin-top:-6px">구글 시트(Apps Script)에 쌓여 있던 질문·답변·사진과 문제 풀이 결과를 Firebase로 옮겨요.
          예전 관리자 비밀번호가 필요해요. 여러 번 눌러도 같은 질문이 두 번 생기지 않아요. (예전 데이터는 지워지지 않아요)</p>
        <div class="row" style="align-items:center">
          <input class="input" id="imp-pw" type="password" placeholder="예전 관리자 비밀번호" autocomplete="off" style="max-width:240px">
          <button class="btn primary small" id="imp-go" style="flex:0 0 auto">가져오기</button>
        </div>
        <p class="edit-hint" id="imp-st" style="margin:10px 0 0"></p>
      </div>` : ''}`;
    if ($('#imp-go')) $('#imp-go').onclick = (e) => importOld(e.currentTarget, $('#imp-pw').value.trim(), $('#imp-st'));
    const lines = (v) => v.split('\n').map(s => s.trim()).filter(Boolean);
    $('#save-filters').onclick = () => updateConfig(c => { c.units = lines($('#c-units').value); c.subjects = lines($('#c-subjects').value); });
    $('#save-pw') && ($('#save-pw').onclick = () => {
      const v = $('#c-pw').value.trim(); if (!v) return toast('비밀번호를 비워 둘 수 없어요');
      updateConfig(c => (c.adminPassword = v));
    });
    $('#reset') && ($('#reset').onclick = async () => {
      if (!confirm('모든 카드·문제·설정·학생 결과가 지워지고 처음 예시로 돌아가요. 계속할까요?')) return;
      await Store.resetAll(); await refresh(); toast('예시로 되돌렸어요'); rerender();
    });
  }

  // 예전 서버(Apps Script) → Firebase. 질문은 하나씩 보내서(사진 때문에) 하나가 실패해도 나머지는 옮겨져요.
  async function importOld(btn, pw, st) {
    if (!pw) return toast('예전 관리자 비밀번호를 적어 주세요');
    const say = (t) => (st.textContent = t);
    btn.disabled = true;
    try {
      say('예전 서버에서 목록을 받는 중…');
      const [boards, list, results] = await Promise.all([QnaAPI.old('boards'), QnaAPI.old('adminList', { pw }), QnaAPI.old('adminResults', { pw })]);
      const pubCount = (bid) => list.filter(q => q.boardId === bid && q.public).length;
      await window.FB.importData({ boards: boards.map(b => ({ ...b, publicCount: pubCount(b.id) })) });
      let ok = 0, bad = 0;
      // 사진은 Firestore 한 문서(1MB)에 들어가게 다시 줄여요
      const shrink = async (src) => resizeImage(new File([await (await fetch(src)).blob()], 'p.jpg', { type: 'image/jpeg' }), 1200, 0.72);
      const pics = async (q, kind, n) => { const out = []; for (let i = 0; i < n; i++) out.push(await shrink(await QnaAPI.old('image', { qid: q.id, kind, idx: i, pw }))); return out; };
      for (const q of list) {
        say(`질문 옮기는 중… ${ok + bad + 1} / ${list.length}`);
        try {
          const imageData = await pics(q, 'q', q.images || 0), answerImageData = await pics(q, 'a', q.answerImages || 0);
          await window.FB.importData({ questions: [{ ...q, imageData, answerImageData }] });
          ok++;
        } catch (e) { bad++; console.warn('질문 옮기기 실패', q.id, e); }
      }
      say('문제 풀이 결과 옮기는 중…');
      await window.FB.importData({ results });
      say(`끝났어요. 게시판 ${boards.length}개, 질문 ${ok}개${bad ? `(실패 ${bad}개 · 다시 누르면 다시 시도해요)` : ''}, 결과 ${results.length}건을 옮겼어요.`);
    } catch (e) {
      say('');
      toast(e.message || '가져오지 못했어요', 6000);
    } finally { btn.disabled = false; }
  }

  async function adminResults() {
    const body0 = $('#admin-body'); body0.innerHTML = '<div class="empty">불러오는 중…</div>';
    let results;
    try { results = (await Store.getResults()).reverse(); }
    catch (e) { body0.innerHTML = `<div class="empty">${esc(e.message || '결과를 불러오지 못했어요')}</div>`; return; }
    // Firebase 모드: 학생이 보낸 답안을 지금 정답으로 다시 채점해요. (학생 화면의 점수는 믿지 않음)
    if (Store.fb) results = results.map(r => {
      if (r.score !== undefined) return r; // 예전 서버에서 옮겨 온 결과
      const quiz = items.find(i => i.id === r.quizId), qs = (quiz && quiz.questions) || [];
      const raw = r.answers || [];
      const score = qs.reduce((n, q, k) => n + (String(raw[k] ?? '').trim() !== '' && isCorrect(q, raw[k]) ? 1 : 0), 0);
      const answers = raw.map((a, k) => (qs[k] && qs[k].type === 'mc' && a !== '' ? `${Number(a) + 1}번` : a));
      return { ...r, score, answers, total: r.total || qs.length };
    });
    const quizzes = [...new Map(results.map(r => [r.quizId, r.quizTitle])).entries()];
    const body = $('#admin-body');
    let sel = 'all';
    const draw = () => {
      const rows = results.filter(r => sel === 'all' || r.quizId === sel);
      const avg = rows.length ? (rows.reduce((a, r) => a + (r.total ? r.score / r.total : 0), 0) / rows.length * 100).toFixed(0) : '-';
      body.innerHTML = `
        <div class="panel">
          <div class="toolbar" style="margin-bottom:12px">
            <select class="select" id="rq"><option value="all">전체 문제집</option>${quizzes.map(([qid, t]) => `<option value="${qid}" ${qid === sel ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
            <span style="flex:1;color:var(--ink-2)">제출 ${rows.length}건 · 평균 정답률 ${avg}${rows.length ? '%' : ''}</span>
            <button class="btn small" id="csv" ${rows.length ? '' : 'disabled'}>엑셀(CSV) 내려받기</button>
            ${Store.mode === 'preview' ? '<button class="btn small danger" id="clear">결과 비우기</button>' : ''}
          </div>
          ${rows.length ? `<div class="table-wrap"><table class="results">
            <thead><tr><th>제출 시각</th><th>학번</th><th>이름</th><th>문제집</th><th>점수</th><th>학생 답</th></tr></thead>
            <tbody>${rows.map(r => `<tr><td>${new Date(r.time).toLocaleString('ko-KR')}</td><td>${esc(r.sid)}</td><td>${esc(r.name)}</td><td>${esc(r.quizTitle)}</td><td><b>${r.score}</b> / ${r.total}</td><td>${esc((r.answers || []).join(' · '))}</td></tr>`).join('')}</tbody>
          </table></div>` : '<div class="empty">아직 제출된 결과가 없어요.</div>'}
        </div>`;
      $('#rq').onchange = (e) => { sel = e.target.value; draw(); };
      $('#csv').onclick = () => {
        const head = ['제출 시각', '학번', '이름', '문제집', '점수', '만점', '학생 답'];
        const data = rows.map(r => [new Date(r.time).toLocaleString('ko-KR'), r.sid, r.name, r.quizTitle, r.score, r.total, (r.answers || []).join(' | ')]);
        const csv = [head, ...data].map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
        a.download = '학생결과.csv'; a.click();
      };
      $('#clear') && ($('#clear').onclick = async () => {
        if (!confirm('미리보기 결과를 모두 지울까요?')) return;
        await Store.clearResults(); adminResults();
      });
    };
    draw();
  }

  /* =====================================================
   * 질문방: 시험별 게시판 → 공개된 질문 / 질문하기 / 내 질문 확인
   * 데이터는 구글 시트(서버)에 저장됩니다. (js/qna-api.js)
   * ===================================================== */
  const qnaState = { grade: '전체', q: '', boards: null, draft: null, listQ: '' };
  const CODES_KEY = 'esr-qna-codes';
  const myCodes = () => { try { return JSON.parse(localStorage.getItem(CODES_KEY) || '[]'); } catch (e) { return []; } };
  const setCodes = (list) => localStorage.setItem(CODES_KEY, JSON.stringify(list.slice(0, 50)));
  const fmtDate = (ms) => { if (!ms) return ''; const d = new Date(Number(ms)); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`; };
  const fmtTime = (ms) => (ms ? new Date(Number(ms)).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const multiline = (s) => esc(s).replace(/\n/g, '<br>');
  const qnaOff = () => `<div class="empty" style="grid-column:1/-1">💬 질문방은 준비 중이에요. 조금만 기다려 주세요!</div>`;
  async function qnaBoards(force) {
    if (!qnaState.boards || force) qnaState.boards = await QnaAPI.call('boards');
    const c = document.querySelector('.section-tab[data-sec="' + (config.sections.find(s => s.kind === 'qna') || {}).id + '"] .count');
    if (c) c.textContent = qnaState.boards.length;
    return qnaState.boards;
  }
  // [data-qimg] 자리에 사진을 불러와 넣습니다. 누르면 크게 보여요.
  function loadQnaImages(root, extra = {}) {
    root.querySelectorAll('[data-qimg]:not([data-loaded])').forEach(async (box) => {
      box.dataset.loaded = '1';
      const [qid, kind, idx] = box.dataset.qimg.split('/');
      try {
        const src = await QnaAPI.image(qid, kind, Number(idx), { ...extra, code: box.dataset.code || extra.code });
        box.innerHTML = `<img src="${esc(src)}" alt="첨부 사진">`;
        box.onclick = () => showImage(src);
      } catch (e) { box.textContent = '사진을 불러오지 못했어요'; box.classList.add('fail'); }
    });
  }
  const imgSlots = (q, kind, n, code) => (n ? `<div class="qa-imgs">${Array.from({ length: n }, (_, k) =>
    `<button type="button" class="qa-img" data-qimg="${q.id}/${kind}/${k}" ${code ? `data-code="${esc(code)}"` : ''}>사진 불러오는 중…</button>`).join('')}</div>` : '');

  /* 첫 화면의 질문방 탭: 시험 게시판 카드 + 학년 필터 */
  function drawQnaHome(box, ed) {
    const grades = config.grades || ['1학년', '2학년', '3학년'];
    if (!grades.includes(qnaState.grade)) qnaState.grade = '전체';
    box.innerHTML = `
      <div class="toolbar">
        <label class="search"><span>🔍</span><input type="search" id="qq" placeholder="게시판 이름으로 검색 (예: 기말고사)" value="${esc(qnaState.q)}" aria-label="검색"></label>
      </div>
      <div class="pills" id="grades" style="margin:-8px 0 20px">
        ${['전체', ...grades].map(g => `<button class="pill ${g === qnaState.grade ? 'active' : ''}" data-grade="${esc(g)}">${esc(g)}</button>`).join('')}
      </div>
      ${ed ? `<div class="notice qna-admin-note">💬 질문 게시판은 서버(구글 시트)에 저장돼서 여기서 바로 고치지 않아요.
        <a class="btn small primary" href="#/admin/qna">질문방 관리로 가기 →</a></div>` : ''}
      <div class="grid" id="grid"><div class="empty" style="grid-column:1/-1">불러오는 중…</div></div>`;
    const grid = $('#grid');
    const draw = () => {
      const q = qnaState.q.trim().toLowerCase();
      const list = (qnaState.boards || []).filter(b => (qnaState.grade === '전체' || b.grade === qnaState.grade) && (!q || String(b.title).toLowerCase().includes(q)));
      grid.innerHTML = list.length ? list.map(b => `
        <article class="card" data-kind="qna">
          <div class="card-top"><div class="card-icon">💬</div>${b.grade ? `<span class="badge">${esc(b.grade)}</span>` : ''}</div>
          <h3><a href="#/qna/${esc(b.id)}">${esc(b.title)}</a></h3>
          <p>${b.publicCount ? `공개된 질문 ${b.publicCount}개` : '아직 공개된 질문이 없어요'}</p>
          <div class="card-foot"><span>질문 보기 · 질문하기</span><span>→</span></div>
        </article>`).join('')
        : `<div class="empty" style="grid-column:1/-1">${(qnaState.boards || []).length ? '조건에 맞는 게시판이 없어요.' : '아직 열린 질문 게시판이 없어요.'}</div>`;
    };
    $('#qq').oninput = (e) => { qnaState.q = e.target.value; draw(); };
    $('#grades').onclick = (e) => {
      const b = e.target.closest('[data-grade]'); if (!b) return;
      qnaState.grade = b.dataset.grade;
      $('#grades').querySelectorAll('[data-grade]').forEach(p => p.classList.toggle('active', p === b));
      draw();
    };
    if (QnaAPI.mode === 'off') { grid.innerHTML = qnaOff(); return; }
    qnaBoards(true).then(draw).catch(() => { grid.innerHTML = '<div class="empty" style="grid-column:1/-1">게시판을 불러오지 못했어요. 잠시 후 다시 열어 주세요.</div>'; });
  }

  /* 게시판 하나: 공개된 질문 / 질문하기 / 내 질문 확인 */
  async function drawQnaBoard(boardId, tab = 'list') {
    const qsec = config.sections.find(s => s.kind === 'qna');
    const back = `<a class="back" href="#/s/${qsec ? qsec.id : ''}">← ${esc(qsec ? qsec.name : '질문방')}</a>`;
    if (QnaAPI.mode === 'off') { app.innerHTML = `<div class="narrow"><div class="page-head">${back}</div>${qnaOff()}</div>`; return; }
    app.innerHTML = `<div class="narrow"><div class="page-head">${back}</div><div class="empty">불러오는 중…</div></div>`;
    let board;
    try { board = (await qnaBoards()).find(b => b.id === boardId) || (await qnaBoards(true)).find(b => b.id === boardId); }
    catch (e) { app.querySelector('.empty').textContent = '게시판을 불러오지 못했어요. 잠시 후 다시 열어 주세요.'; return; }
    if (!board) { app.querySelector('.empty').innerHTML = '게시판을 찾을 수 없어요.'; return; }
    if (!location.hash.startsWith(`#/qna/${boardId}`)) return; // 그새 다른 화면으로 옮겨 갔으면 그리지 않음
    const TABS = { list: '📋 공개된 질문', ask: '✍️ 질문하기', mine: '🔑 내 질문 확인' };
    if (!TABS[tab]) tab = 'list';
    app.innerHTML = `
      <div class="narrow">
        <div class="page-head">${back}</div>
        <div class="panel quiz-head qna-head">
          <div class="card-icon">💬</div>
          <div><h2>${esc(board.title)}</h2><div class="sub">${esc(board.grade || '')}${board.grade ? ' · ' : ''}질문 게시판</div></div>
        </div>
        <div class="qna-tabs" role="tablist">${Object.entries(TABS).map(([k, v]) =>
          `<a role="tab" class="${k === tab ? 'on' : ''}" href="#/qna/${esc(boardId)}/${k}">${v}</a>`).join('')}</div>
        <div id="qna-body"></div>
      </div>`;
    const body = $('#qna-body');
    if (tab === 'ask') return qnaAsk(body, board);
    if (tab === 'mine') return qnaMine(body);
    return qnaList(body, board);
  }

  async function qnaList(body, board) {
    body.innerHTML = '<div class="empty">불러오는 중…</div>';
    let list;
    try { list = await QnaAPI.call('publicList', { boardId: board.id }); }
    catch (e) { body.innerHTML = '<div class="empty">질문을 불러오지 못했어요. 잠시 후 다시 열어 주세요.</div>'; return; }
    body.innerHTML = `
      ${list.length ? `<label class="search qa-search"><span>🔍</span><input type="search" id="lq" placeholder="질문·답변 내용으로 찾기" value="${esc(qnaState.listQ)}"></label>` : ''}
      <div id="qa-list"></div>`;
    const draw = () => {
      const q = qnaState.listQ.trim().toLowerCase();
      const rows = list.filter(x => !q || `${x.title} ${x.body} ${x.answer}`.toLowerCase().includes(q));
      $('#qa-list').innerHTML = rows.length ? rows.map(x => `
        <details class="qa panel">
          <summary><span class="qa-q">Q</span><span class="qa-title">${esc(x.title || String(x.body).slice(0, 40) || '사진 질문')}</span><span class="qa-date">${fmtDate(x.answeredAt || x.createdAt)}</span></summary>
          <div class="qa-body">
            ${x.body ? `<p>${multiline(x.body)}</p>` : ''}${imgSlots(x, 'q', x.images)}
            <div class="qa-answer"><div class="qa-a-head">🧑‍🏫 선생님 답변</div>${x.answer ? `<p>${multiline(x.answer)}</p>` : ''}${imgSlots(x, 'a', x.answerImages)}</div>
          </div>
        </details>`).join('')
        : `<div class="empty">${list.length ? '찾는 내용의 질문이 없어요.' : '아직 공개된 질문이 없어요.<br>궁금한 게 있으면 ‘✍️ 질문하기’에서 물어보세요!'}</div>`;
      $('#qa-list').querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => d.open && loadQnaImages(d)));
    };
    draw();
    if ($('#lq')) $('#lq').oninput = (e) => { qnaState.listQ = e.target.value; draw(); };
  }

  // 로그인이 필요한 탭에서 보여 줄 안내
  function loginPanel(body, text, redraw) {
    body.innerHTML = `<div class="panel" style="text-align:center">
      <p style="margin-top:0">${text}</p>
      <button class="btn primary wide" id="q-login">🏫 학교 계정으로 로그인</button>
      <p class="edit-hint" style="margin:10px 0 0">처음 한 번만 학번·이름을 적으면 돼요. 학번·이름은 선생님만 볼 수 있어요.</p></div>`;
    $('#q-login').onclick = async (e) => {
      e.currentTarget.disabled = true;
      try { await studentLogin(); } catch (err) { if (err.message) toast(err.message); }
      redraw();
    };
  }

  /* Firebase 모드: 질문하기 (학교 계정) */
  function qnaAskFB(body, board) {
    const FB = window.FB;
    if (!FB.user || !FB.profile) return loginPanel(body, '질문하려면 <b>학교 구글 계정</b>으로 로그인해 주세요.', () => qnaAskFB(body, board));
    if (!qnaState.draft || qnaState.draft.boardId !== board.id) qnaState.draft = { boardId: board.id, title: '', body: '', images: [] };
    const D = qnaState.draft;
    const draw = () => {
      body.innerHTML = `
        <form class="panel qna-form" id="ask">
          <div class="notice">🔒 질문은 <b>선생님만</b> 볼 수 있어요. 학번·이름은 다른 친구들에게 보이지 않아요.<br>
            선생님이 답변한 뒤, 다른 친구들에게도 도움이 되는 질문은 <b>이름 없이</b> ‘공개된 질문’에 올라갈 수 있어요.</div>
          ${whoLine()}
          <div class="field"><label for="a-title">제목</label><input class="input" id="a-title" placeholder="예: 엘니뇨 때 동태평양 기압이 왜 낮아지나요?" value="${esc(D.title)}" maxlength="80"></div>
          <div class="field"><label for="a-body">질문 내용</label><textarea class="input" id="a-body" rows="6" placeholder="궁금한 내용을 자유롭게 적어 주세요. 문제 번호나 교과서 쪽수를 적어 주면 더 좋아요." maxlength="3000">${esc(D.body)}</textarea></div>
          <div class="field"><label>사진 첨부 <span class="edit-hint">(선택, 3장까지 · 문제나 필기를 찍어 올려도 돼요)</span></label>
            <div class="qa-imgs">${D.images.map((src, k) => `<span class="qa-img thumb"><img src="${esc(src)}" alt=""><button type="button" class="x-btn" data-rm="${k}" title="사진 빼기">✕</button></span>`).join('')}
              ${D.images.length < 3 ? '<button type="button" class="add-slot qa-add" id="a-img">📷 사진 넣기</button>' : ''}</div></div>
          <button class="btn primary wide" id="a-send">질문 보내기 ✉️</button>
        </form>`;
      const keep = () => { D.title = $('#a-title').value; D.body = $('#a-body').value; };
      wireWho(body, () => qnaAskFB(body, board));
      body.querySelector('form').oninput = keep;
      body.querySelectorAll('[data-rm]').forEach(b => (b.onclick = () => { keep(); D.images.splice(Number(b.dataset.rm), 1); draw(); }));
      if ($('#a-img')) $('#a-img').onclick = async () => {
        keep();
        const file = await pickImage(); if (!file) return;
        try { D.images.push(await resizeImage(file, 1200, 0.72)); } catch (e) { toast(e.message); } // 사진 3장이 한 문서(1MB)에 들어가게
        draw();
      };
      $('#ask').onsubmit = async (e) => {
        e.preventDefault(); keep();
        if (!D.title.trim() && !D.body.trim() && !D.images.length) { toast('질문 내용을 적어 주세요'); $('#a-body').focus(); return; }
        const btn = $('#a-send'); btn.disabled = true; btn.textContent = '보내는 중…';
        try {
          await QnaAPI.call('ask', { boardId: board.id, title: D.title.trim(), body: D.body.trim(), images: D.images });
          qnaState.draft = null;
          body.innerHTML = `
            <div class="panel score-box qna-done">
              <div style="font-size:40px">✉️</div>
              <h3 style="margin:6px 0">질문을 보냈어요!</h3>
              <p class="edit-hint">선생님이 답변하면 <b>🔑 내 질문</b>에서 볼 수 있어요. 다른 기기에서도 같은 학교 계정으로 로그인하면 보여요.</p>
              <div class="q-buttons" style="justify-content:center">
                <a class="btn" href="#/qna/${esc(board.id)}/ask" id="again">질문 더 하기</a>
                <a class="btn primary" href="#/qna/${esc(board.id)}/mine">🔑 내 질문</a>
              </div>
            </div>`;
          $('#again').onclick = (ev) => { ev.preventDefault(); qnaAskFB(body, board); };
        } catch (err) {
          toast(err.message || '보내지 못했어요. 잠시 후 다시 시도해 주세요.', 6000);
          btn.disabled = false; btn.textContent = '질문 보내기 ✉️';
        }
      };
    };
    draw();
  }

  /* Firebase 모드: 내 질문 (로그인한 계정의 질문 전부) */
  async function qnaMineFB(body) {
    const FB = window.FB;
    if (!FB.user) return loginPanel(body, '내 질문과 선생님 답변을 보려면 <b>학교 구글 계정</b>으로 로그인해 주세요.', () => qnaMineFB(body));
    body.innerHTML = `${FB.profile ? whoLine() : ''}<div id="mine"><div class="empty">불러오는 중…</div></div>`;
    wireWho(body, () => qnaMineFB(body));
    let list;
    try { list = await QnaAPI.call('mine'); }
    catch (e) { $('#mine').innerHTML = `<div class="empty">${esc(e.message || '불러오지 못했어요. 잠시 후 다시 열어 주세요.')}</div>`; return; }
    list.sort((a, b) => b.createdAt - a.createdAt);
    $('#mine').innerHTML = list.length ? list.map(x => {
      const st = x.public ? ['pub', '🌐 공개됨'] : x.answeredAt ? ['done', '✅ 답변 완료'] : ['wait', '⏳ 답변 기다리는 중'];
      return `
        <div class="panel qa mine">
          <div class="qa-meta"><span class="st ${st[0]}">${st[1]}</span><span>${esc(x.boardTitle)}</span><span>${fmtDate(x.createdAt)}</span></div>
          <h4>${esc(x.title || '(제목 없음)')}</h4>
          ${x.body ? `<p>${multiline(x.body)}</p>` : ''}${imgSlots(x, 'q', x.images)}
          ${x.answeredAt ? `<div class="qa-answer"><div class="qa-a-head">🧑‍🏫 선생님 답변</div>${x.answer ? `<p>${multiline(x.answer)}</p>` : ''}${imgSlots(x, 'a', x.answerImages)}</div>` : ''}
        </div>`;
    }).join('') : '<div class="empty">아직 보낸 질문이 없어요.</div>';
    loadQnaImages($('#mine'));
  }

  function qnaAsk(body, board) {
    if (Store.fb) return qnaAskFB(body, board);
    const me = JSON.parse(localStorage.getItem('esr-student') || '{}');
    if (!qnaState.draft || qnaState.draft.boardId !== board.id) qnaState.draft = { boardId: board.id, sid: me.sid || '', name: me.name || '', title: '', body: '', images: [] };
    const D = qnaState.draft;
    const draw = () => {
      body.innerHTML = `
        <form class="panel qna-form" id="ask">
          <div class="notice">🔒 질문은 <b>선생님만</b> 볼 수 있어요. 학번·이름은 다른 친구들에게 보이지 않아요.<br>
            선생님이 답변한 뒤, 다른 친구들에게도 도움이 되는 질문은 <b>이름 없이</b> ‘공개된 질문’에 올라갈 수 있어요.</div>
          <div class="row">
            <div class="field"><label for="a-sid">학번</label><input class="input" id="a-sid" inputmode="numeric" placeholder="예: 10203" value="${esc(D.sid)}" maxlength="20"></div>
            <div class="field"><label for="a-name">이름</label><input class="input" id="a-name" placeholder="이름" value="${esc(D.name)}" maxlength="20"></div>
          </div>
          <div class="field"><label for="a-title">제목</label><input class="input" id="a-title" placeholder="예: 엘니뇨 때 동태평양 기압이 왜 낮아지나요?" value="${esc(D.title)}" maxlength="80"></div>
          <div class="field"><label for="a-body">질문 내용</label><textarea class="input" id="a-body" rows="6" placeholder="궁금한 내용을 자유롭게 적어 주세요. 문제 번호나 교과서 쪽수를 적어 주면 더 좋아요." maxlength="3000">${esc(D.body)}</textarea></div>
          <div class="field"><label>사진 첨부 <span class="edit-hint">(선택, 3장까지 · 문제나 필기를 찍어 올려도 돼요)</span></label>
            <div class="qa-imgs">${D.images.map((src, k) => `<span class="qa-img thumb"><img src="${esc(src)}" alt=""><button type="button" class="x-btn" data-rm="${k}" title="사진 빼기">✕</button></span>`).join('')}
              ${D.images.length < 3 ? '<button type="button" class="add-slot qa-add" id="a-img">📷 사진 넣기</button>' : ''}</div></div>
          <button class="btn primary wide" id="a-send">질문 보내기 ✉️</button>
        </form>`;
      const keep = () => { D.sid = $('#a-sid').value.trim(); D.name = $('#a-name').value.trim(); D.title = $('#a-title').value; D.body = $('#a-body').value; };
      body.querySelector('form').oninput = keep;
      body.querySelectorAll('[data-rm]').forEach(b => (b.onclick = () => { keep(); D.images.splice(Number(b.dataset.rm), 1); draw(); }));
      if ($('#a-img')) $('#a-img').onclick = async () => {
        keep();
        const file = await pickImage(); if (!file) return;
        try { D.images.push(await resizeImage(file, 1600)); } catch (e) { toast(e.message); }
        draw();
      };
      $('#ask').onsubmit = async (e) => {
        e.preventDefault(); keep();
        if (!D.sid || !D.name) { toast('학번과 이름을 적어 주세요'); (D.sid ? $('#a-name') : $('#a-sid')).focus(); return; }
        if (!D.title.trim() && !D.body.trim() && !D.images.length) { toast('질문 내용을 적어 주세요'); $('#a-body').focus(); return; }
        const btn = $('#a-send'); btn.disabled = true; btn.textContent = '보내는 중… (사진이 있으면 조금 걸려요)';
        try {
          const r = await QnaAPI.call('ask', { boardId: board.id, sid: D.sid, name: D.name, title: D.title.trim(), body: D.body.trim(), images: D.images });
          localStorage.setItem('esr-student', JSON.stringify({ sid: D.sid, name: D.name }));
          setCodes([{ code: r.code, boardId: board.id, t: Date.now() }, ...myCodes()]);
          qnaState.draft = null;
          body.innerHTML = `
            <div class="panel score-box qna-done">
              <div style="font-size:40px">✉️</div>
              <h3 style="margin:6px 0">질문을 보냈어요!</h3>
              <div class="code-box">확인 번호 <b>${esc(r.code)}</b></div>
              <p class="edit-hint">이 기기에는 확인 번호가 자동으로 저장돼요.<br>다른 기기에서 답변을 보려면 이 번호를 적어 두세요.</p>
              <div class="q-buttons" style="justify-content:center">
                <a class="btn" href="#/qna/${esc(board.id)}/ask" id="again">질문 더 하기</a>
                <a class="btn primary" href="#/qna/${esc(board.id)}/mine">🔑 내 질문 확인</a>
              </div>
            </div>`;
          $('#again').onclick = (ev) => { ev.preventDefault(); qnaAsk(body, board); };
        } catch (err) {
          toast(err.message || '보내지 못했어요. 잠시 후 다시 시도해 주세요.');
          btn.disabled = false; btn.textContent = '질문 보내기 ✉️';
        }
      };
    };
    draw();
  }

  async function qnaMine(body) {
    if (Store.fb) return qnaMineFB(body);
    const codes = myCodes();
    body.innerHTML = `
      <form class="panel code-form" id="cf">
        <label for="cin">다른 기기에서 받은 확인 번호가 있나요?</label>
        <div class="row" style="align-items:center"><input class="input" id="cin" placeholder="예: AB12CD" maxlength="6" style="text-transform:uppercase"><button class="btn primary" style="flex:0 0 auto">추가</button></div>
      </form>
      <div id="mine"><div class="empty">${codes.length ? '불러오는 중…' : '이 기기에서 보낸 질문이 없어요.'}</div></div>`;
    $('#cf').onsubmit = (e) => {
      e.preventDefault();
      const c = $('#cin').value.trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(c)) return toast('확인 번호 6자리를 정확히 적어 주세요');
      if (!myCodes().some(x => x.code === c)) setCodes([{ code: c, t: Date.now() }, ...myCodes()]);
      qnaMine(body);
    };
    if (!codes.length) return;
    let list;
    try { list = await QnaAPI.call('mine', { codes: codes.map(c => c.code) }); }
    catch (e) { $('#mine').innerHTML = '<div class="empty">불러오지 못했어요. 잠시 후 다시 열어 주세요.</div>'; return; }
    const missing = codes.filter(c => !list.some(q => q.code === c.code));
    list.sort((a, b) => b.createdAt - a.createdAt);
    $('#mine').innerHTML = list.map(x => {
      const st = x.public ? ['pub', '🌐 공개됨'] : x.answeredAt ? ['done', '✅ 답변 완료'] : ['wait', '⏳ 답변 기다리는 중'];
      return `
        <div class="panel qa mine">
          <div class="qa-meta"><span class="st ${st[0]}">${st[1]}</span><span>${esc(x.boardTitle)}</span><span>${fmtDate(x.createdAt)}</span><span class="code">번호 ${esc(x.code)}</span>
            <button type="button" class="btn small" data-forget="${esc(x.code)}" title="이 기기에서 목록 지우기">목록에서 빼기</button></div>
          <h4>${esc(x.title || '(제목 없음)')}</h4>
          ${x.body ? `<p>${multiline(x.body)}</p>` : ''}${imgSlots(x, 'q', x.images, x.code)}
          ${x.answeredAt ? `<div class="qa-answer"><div class="qa-a-head">🧑‍🏫 선생님 답변</div>${x.answer ? `<p>${multiline(x.answer)}</p>` : ''}${imgSlots(x, 'a', x.answerImages, x.code)}</div>` : ''}
        </div>`;
    }).join('') + (missing.length ? `<p class="edit-hint">찾을 수 없는 번호: ${missing.map(c => esc(c.code)).join(', ')} (선생님이 지운 질문이거나 번호가 틀렸어요)
      <button type="button" class="btn small" id="forget-missing">이 번호들 지우기</button></p>` : '');
    loadQnaImages($('#mine'));
    $('#mine').querySelectorAll('[data-forget]').forEach(b => (b.onclick = () => { setCodes(myCodes().filter(c => c.code !== b.dataset.forget)); qnaMine(body); }));
    if ($('#forget-missing')) $('#forget-missing').onclick = () => { setCodes(myCodes().filter(c => !missing.some(m => m.code === c.code))); qnaMine(body); };
  }

  /* =====================================================
   * 수업자료 학습지: 관리자 화면에서 PDF를 끌어다 놓아 올립니다.
   * 파일은 선생님 구글 드라이브, 목록은 구글 시트에 저장돼요. (질문방과 같은 서버)
   * ===================================================== */
  let pendingUpload = null; // 첫 화면 「학습지 올리기」 카드에 놓은 파일
  const fmtSize = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB');

  // 파일을 끌어다 놓을 수 있는 칸으로 만들기
  function dropTarget(el, onFiles) {
    let depth = 0;
    el.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; el.classList.add('drag-over'); });
    el.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    el.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; el.classList.remove('drag-over'); } });
    el.addEventListener('drop', (e) => {
      e.preventDefault(); depth = 0; el.classList.remove('drag-over');
      const files = [...(e.dataTransfer.files || [])]; if (files.length) onFiles(files);
    });
  }

  // 서버에서 학습지 목록 받기 → 첫 화면 카드에 반영
  async function loadServerMaterials() {
    if (QnaAPI.mode === 'off') return;
    try { Store.setServerMaterials(await QnaAPI.call('materials')); }
    catch (e) { return; } // 서버가 아직 학습지 기능을 모르면(새 버전 배포 전) 조용히 넘어감
    items = await Store.getItems();
    const onHome = !location.hash || location.hash === '#/' || location.hash.startsWith('#/s/');
    if (onHome && !app.querySelector('.is-editing')) rerender();
  }

  // 질문방·학습지가 함께 쓰는 서버 관리자 비밀번호 (구글 Apps Script 코드에 적은 것)
  const SERVER_PWK = 'esr-qna-pw';
  function serverLogin(body, title, onOk) {
    body.innerHTML = `
      <form class="panel narrow" id="slogin" style="max-width:420px;margin:0">
        <h3 style="margin-top:0">${esc(title)}</h3>
        <div class="field"><input class="input" type="password" id="spw" autocomplete="current-password" autofocus></div>
        ${QnaAPI.mode === 'mock' ? `<p class="edit-hint">지금은 내 컴퓨터의 시험용 서버예요. 비밀번호: ${QnaAPI.mockPassword}</p>` : '<p class="edit-hint">구글 Apps Script 코드 맨 위에 적은 비밀번호예요. (질문방과 같아요)</p>'}
        <button class="btn primary" style="width:100%">들어가기</button>
      </form>`;
    $('#slogin').onsubmit = async (e) => {
      e.preventDefault();
      const v = $('#spw').value;
      try { await QnaAPI.call('adminCheck', { pw: v }); sessionStorage.setItem(SERVER_PWK, v); onOk(); }
      catch (err) { toast(err.auth ? '비밀번호가 맞지 않아요' : (err.message || '서버에 연결하지 못했어요')); $('#spw').select(); }
    };
  }

  async function adminMaterials(body) {
    if (QnaAPI.mode === 'off') {
      body.innerHTML = `<div class="panel"><h3 style="margin-top:0">서버가 아직 연결되지 않았어요</h3>
        <p>구글 Apps Script를 배포한 뒤, 받은 주소를 <code>js/qna-api.js</code>의 <code>QNA_URL</code>에 넣으면 연결돼요.</p></div>`;
      return;
    }
    const pw = sessionStorage.getItem(SERVER_PWK);
    if (!pw) return serverLogin(body, '학습지 관리자 비밀번호', () => adminMaterials(body));
    const A = async (action, data = {}) => {
      try { return await QnaAPI.call(action, { ...data, pw }); }
      catch (err) { if (err.auth) { sessionStorage.removeItem(SERVER_PWK); adminMaterials(body); } throw err; }
    };

    let list;
    body.innerHTML = '<div class="empty">불러오는 중…</div>';
    try { list = await QnaAPI.call('materials'); }
    catch (err) {
      body.innerHTML = `<div class="panel"><h3 style="margin-top:0">학습지 목록을 불러오지 못했어요</h3>
        <p>${esc(err.message || '')}</p>
        <p class="edit-hint">‘알 수 없는 요청이에요’가 나오면, 구글 Apps Script에 새 서버 코드(server/qna-apps-script.gs)를 붙여 넣고 [배포 → 배포 관리 → 새 버전]으로 다시 배포해 주세요.</p></div>`;
      return;
    }
    const syncHome = async () => { Store.setServerMaterials(list); items = await Store.getItems(); };
    await syncHome();
    let drafts = []; // 올리기 전 파일들: { file, title, unit, subjects, desc, icon, state, error }

    const subjToggles = (sel, attr) => config.subjects.map(s =>
      `<button type="button" class="tag tag-toggle ${sel.includes(s) ? 'on' : ''}" ${attr} data-s="${esc(s)}">${esc(s)}</button>`).join('');
    const unitSelect = (v, attr) => `<select class="mini-select" ${attr}><option value="">단원 없음</option>${config.units.map(u => `<option ${u === v ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>`;

    const draw = () => {
      body.innerHTML = `
        <div class="panel">
          <h3 style="margin-top:0">📂 학습지 올리기</h3>
          <label class="drop-zone" id="dz">
            <input type="file" id="dz-input" accept="application/pdf,.pdf,.hwp,.hwpx,.doc,.docx,.ppt,.pptx" multiple hidden>
            <span class="dz-big">📄</span>
            <b>PDF 파일을 여기에 끌어다 놓으세요</b>
            <span>또는 눌러서 파일 고르기 · 여러 개도 한 번에 돼요 · 20MB까지</span>
          </label>
          <p class="edit-hint">한글(HWP)·워드·PPT 파일은 그 프로그램에서 <b>[파일 → PDF로 저장]</b>한 뒤 올려 주세요.</p>
          ${drafts.length ? `<div class="mat-drafts">${drafts.map((d, k) => `
            <div class="mat-row draft ${d.state}" data-k="${k}">
              <button type="button" class="card-icon icon-edit" data-df="icon" title="아이콘 바꾸기">${esc(d.icon || '📄')}</button>
              <div class="mat-main">
                <input class="mini-input mat-title" data-df="title" value="${esc(d.title)}" placeholder="제목" maxlength="80">
                <input class="mini-input" data-df="desc" value="${esc(d.desc)}" placeholder="설명 (예: 1차시 활동지)" maxlength="300">
                <div class="tags">${unitSelect(d.unit, 'data-df="unit"')}${subjToggles(d.subjects, 'data-df="subj"')}</div>
                <div class="edit-hint">📎 ${esc(d.file.name)} · ${fmtSize(d.file.size)}${d.state === 'up' ? ' · ⏳ 올리는 중…' : ''}${d.error ? ` · <b style="color:var(--danger)">${esc(d.error)}</b>` : ''}</div>
              </div>
              <button type="button" class="btn small" data-df="rm" title="빼기" ${d.state === 'up' ? 'disabled' : ''}>✕</button>
            </div>`).join('')}</div>
            <div class="modal-actions" style="margin-top:12px">
              <button type="button" class="btn" id="dz-cancel">모두 취소</button>
              <button type="button" class="btn primary" id="dz-upload">⬆️ ${drafts.length}개 올리기</button>
            </div>` : ''}
        </div>
        <div class="panel">
          <div class="qa-admin-top"><h3 style="margin:0">📚 올린 학습지 <span class="edit-hint">${list.length}개</span></h3><span style="flex:1"></span>
            <button type="button" class="btn small" id="mlogout">로그아웃</button></div>
          <p class="edit-hint">학생 화면 「수업자료」 맨 앞에 이 순서대로 나와요. 고친 내용은 칸을 벗어나면 바로 저장돼요.</p>
          ${list.length ? list.map((m, n) => `
            <div class="mat-row" data-mid="${esc(m.id)}">
              <button type="button" class="card-icon icon-edit" data-mf="icon" title="아이콘 바꾸기">${esc(m.icon || '📄')}</button>
              <div class="mat-main">
                <input class="mini-input mat-title" data-mf="title" value="${esc(m.title)}" maxlength="80">
                <input class="mini-input" data-mf="desc" value="${esc(m.desc)}" placeholder="설명" maxlength="300">
                <div class="tags">${unitSelect(m.unit, 'data-mf="unit"')}${subjToggles(m.subjects || [], 'data-mf="subj"')}</div>
                <div class="edit-hint">${fmtDate(m.createdAt)} 올림 · ${fmtSize(m.size)} · <a href="materials/view.html?sid=${encodeURIComponent(m.id)}" target="_blank" rel="noopener">학생 화면으로 보기 ↗</a></div>
              </div>
              <div class="mat-tools">
                <button type="button" class="btn small" data-mf="up" ${n === 0 ? 'disabled' : ''} title="앞으로">▲</button>
                <button type="button" class="btn small" data-mf="down" ${n === list.length - 1 ? 'disabled' : ''} title="뒤로">▼</button>
                <button type="button" class="btn small danger" data-mf="del" title="지우기">🗑</button>
              </div>
            </div>`).join('') : '<div class="empty">아직 올린 학습지가 없어요.</div>'}
        </div>`;
      wire();
    };

    const addFiles = (files) => {
      const bad = [];
      files.forEach(f => {
        const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
        if (!isPdf) return bad.push(f.name);
        if (f.size > 20 * 1048576) return bad.push(f.name + ' (20MB 넘음)');
        drafts.push({ file: f, title: f.name.replace(/\.pdf$/i, '').trim(), desc: '', icon: '',
          unit: filter.unit !== '전체' ? filter.unit : '', subjects: filter.subject !== '전체' ? [filter.subject] : [], state: 'ready', error: '' });
      });
      if (bad.length) toast(`PDF만 올릴 수 있어요: ${bad.join(', ')} → 한글·워드·PPT에서 [PDF로 저장] 후 올려 주세요`, 6000);
      draw();
    };
    const toBase64 = (file) => new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, ''));
      r.onerror = () => rej(new Error('파일을 읽지 못했어요'));
      r.readAsDataURL(file);
    });
    const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (err) { toast(err.message || '실패했어요'); btn.disabled = false; } };

    function wire() {
      const dz = $('#dz');
      dropTarget(dz, addFiles);
      $('#dz-input').onchange = (e) => { addFiles([...e.target.files]); };
      $('#mlogout').onclick = () => { sessionStorage.removeItem(SERVER_PWK); adminMaterials(body); };

      // 올리기 전 칸 고치기
      body.querySelectorAll('.mat-row.draft').forEach(row => {
        const d = drafts[Number(row.dataset.k)];
        row.querySelector('[data-df="title"]').oninput = (e) => (d.title = e.target.value);
        row.querySelector('[data-df="desc"]').oninput = (e) => (d.desc = e.target.value);
        row.querySelector('[data-df="unit"]').onchange = (e) => (d.unit = e.target.value);
        row.querySelectorAll('[data-df="subj"]').forEach(b => (b.onclick = () => {
          const s = b.dataset.s; b.classList.toggle('on');
          d.subjects = d.subjects.includes(s) ? d.subjects.filter(x => x !== s) : [...d.subjects, s];
        }));
        row.querySelector('[data-df="icon"]').onclick = (e) => pickIcon(e.currentTarget, (ic) => { d.icon = ic; draw(); });
        row.querySelector('[data-df="rm"]').onclick = () => { drafts.splice(drafts.indexOf(d), 1); draw(); };
      });
      if ($('#dz-cancel')) $('#dz-cancel').onclick = () => { drafts = []; draw(); };
      if ($('#dz-upload')) $('#dz-upload').onclick = async (e) => {
        e.currentTarget.disabled = true;
        let ok = 0;
        for (const d of [...drafts]) {
          if (!d.title.trim()) { d.error = '제목을 적어 주세요'; continue; }
          d.state = 'up'; d.error = ''; draw();
          try {
            const m = await A('adminMaterialAdd', { data: await toBase64(d.file),
              material: { title: d.title, desc: d.desc, unit: d.unit, subjects: d.subjects, icon: d.icon } });
            list.unshift(m); drafts.splice(drafts.indexOf(d), 1); ok++;
          } catch (err) { d.state = 'ready'; d.error = err.message || '올리지 못했어요'; if (err.auth) return; }
        }
        await syncHome(); draw();
        if (ok) toast(`${ok}개 올렸어요. 학생들 「수업자료」에 바로 보여요.`);
      };

      // 올린 학습지 고치기
      body.querySelectorAll('.mat-row[data-mid]').forEach(row => {
        const m = list.find(x => x.id === row.dataset.mid);
        const save = async (patch) => {
          const next = { ...m, ...patch };
          if (!String(next.title).trim()) { toast('제목을 비워 둘 수 없어요'); return draw(); }
          try { Object.assign(m, await A('adminMaterialSave', { material: next })); await syncHome(); savedFlash(); }
          catch (err) { toast(err.message || '저장하지 못했어요'); }
        };
        row.querySelector('[data-mf="title"]').onchange = (e) => save({ title: e.target.value.trim() });
        row.querySelector('[data-mf="desc"]').onchange = (e) => save({ desc: e.target.value.trim() });
        row.querySelector('[data-mf="unit"]').onchange = (e) => save({ unit: e.target.value });
        row.querySelectorAll('[data-mf="subj"]').forEach(b => (b.onclick = () => {
          const s = b.dataset.s, cur = m.subjects || []; b.classList.toggle('on');
          save({ subjects: cur.includes(s) ? cur.filter(x => x !== s) : [...cur, s] });
        }));
        row.querySelector('[data-mf="icon"]').onclick = (e) => pickIcon(e.currentTarget, async (ic) => { await save({ icon: ic }); draw(); });
        row.querySelectorAll('[data-mf="up"],[data-mf="down"]').forEach(btn => (btn.onclick = () => busy(btn, async () => {
          const dir = btn.dataset.mf === 'up' ? -1 : 1;
          await A('adminMaterialMove', { id: m.id, dir });
          const i = list.indexOf(m); [list[i], list[i + dir]] = [list[i + dir], list[i]];
          await syncHome(); draw();
        })));
        const del = row.querySelector('[data-mf="del"]');
        del.onclick = () => busy(del, async () => {
          if (!confirm(`‘${m.title}’ 학습지를 지울까요?\n학생 화면에서 바로 사라지고, 파일은 구글 드라이브 휴지통으로 가요(30일 안에 되살릴 수 있어요).`)) { del.disabled = false; return; }
          await A('adminMaterialDelete', { id: m.id });
          list = list.filter(x => x !== m); await syncHome(); draw(); toast('지웠어요');
        });
      });
    }

    draw();
    if (pendingUpload) { const f = pendingUpload; pendingUpload = null; addFiles(f); }
  }

  /* 관리자: 질문방 (게시판 만들기, 질문 확인·답변·전체 공개) */
  async function adminQna(body) {
    const PWK = 'esr-qna-pw';
    const pw = Store.fb ? 'firebase' : sessionStorage.getItem(PWK); // Firebase 모드는 선생님 구글 로그인으로 확인
    if (QnaAPI.mode === 'off') {
      body.innerHTML = `<div class="panel"><h3 style="margin-top:0">질문방 서버가 아직 연결되지 않았어요</h3>
        <p>구글 시트에 Apps Script를 배포한 뒤, 받은 주소를 <code>js/qna-api.js</code>의 <code>QNA_URL</code>에 넣으면 연결돼요.</p></div>`;
      return;
    }
    if (!pw) {
      body.innerHTML = `
        <form class="panel narrow" id="qlogin" style="max-width:420px;margin:0">
          <h3 style="margin-top:0">질문방 관리자 비밀번호</h3>
          <div class="field"><input class="input" type="password" id="qpw" autocomplete="current-password" autofocus></div>
          ${QnaAPI.mode === 'mock' ? `<p class="edit-hint">지금은 내 컴퓨터의 시험용 서버예요. 비밀번호: ${QnaAPI.mockPassword}</p>` : '<p class="edit-hint">구글 Apps Script 코드 맨 위에 적은 비밀번호예요.</p>'}
          <button class="btn primary" style="width:100%">들어가기</button>
        </form>`;
      $('#qlogin').onsubmit = async (e) => {
        e.preventDefault();
        const v = $('#qpw').value;
        try { await QnaAPI.call('adminCheck', { pw: v }); sessionStorage.setItem(PWK, v); adminQna(body); }
        catch (err) { toast(err.auth ? '비밀번호가 맞지 않아요' : (err.message || '서버에 연결하지 못했어요')); $('#qpw').select(); }
      };
      return;
    }
    const A = async (action, data = {}) => {
      try { return await QnaAPI.call(action, { ...data, pw }); }
      catch (err) { if (err.auth) { sessionStorage.removeItem(PWK); adminQna(body); } throw err; }
    };
    const S = adminQna.S = adminQna.S || { board: '', status: 'wait' };
    const grades = config.grades || ['1학년', '2학년', '3학년'];
    body.innerHTML = '<div class="empty">불러오는 중…</div>';
    let boards, list;
    try { [boards, list] = await Promise.all([qnaBoards(true), A('adminList')]); }
    catch (err) { body.innerHTML = `<div class="empty">${esc(err.message || '불러오지 못했어요')}</div>`; return; }
    if (S.board && !boards.some(b => b.id === S.board)) S.board = '';
    const bName = (id) => { const b = boards.find(x => x.id === id); return b ? `${b.grade ? b.grade + ' · ' : ''}${b.title}` : '(지운 게시판)'; };
    const STATUS = { wait: '⏳ 답변 대기', private: '✅ 답변함 · 비공개', pub: '🌐 공개 중', all: '전체' };
    const stOf = (q) => (q.public ? 'pub' : q.answeredAt ? 'private' : 'wait');

    const drawAll = () => {
      const inBoard = list.filter(q => !S.board || q.boardId === S.board);
      const cnt = (k) => inBoard.filter(q => k === 'all' || stOf(q) === k).length;
      const rows = inBoard.filter(q => S.status === 'all' || stOf(q) === S.status);
      body.innerHTML = `
        <div class="panel">
          <div class="qa-admin-top"><h3 style="margin:0">📁 질문 게시판</h3><span style="flex:1"></span>
            ${Store.fb ? '' : '<button type="button" class="btn small" id="qlogout">질문방 로그아웃</button>'}</div>
          <p class="edit-hint">시험마다 게시판을 만들어요. 학생 화면 ‘질문방’ 탭에 이 순서대로 보여요.</p>
          <div class="board-list">${boards.map((b, n) => `
            <div class="board-row" data-bid="${esc(b.id)}">
              <select class="mini-select" data-bf="grade"><option value="">학년 없음</option>${grades.map(g => `<option ${g === b.grade ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
              <input class="mini-input" data-bf="title" value="${esc(b.title)}" maxlength="60">
              <span class="edit-hint">질문 ${list.filter(q => q.boardId === b.id).length}</span>
              <button type="button" class="btn small" data-bact="up" ${n === 0 ? 'disabled' : ''} title="위로">▲</button>
              <button type="button" class="btn small" data-bact="down" ${n === boards.length - 1 ? 'disabled' : ''} title="아래로">▼</button>
              <button type="button" class="btn small danger" data-bact="del" title="게시판 지우기">🗑</button>
            </div>`).join('') || '<div class="empty">아직 게시판이 없어요.</div>'}</div>
          <form class="board-row new" id="bnew">
            <select class="mini-select" id="bn-grade"><option value="">학년 없음</option>${grades.map(g => `<option>${esc(g)}</option>`).join('')}</select>
            <input class="mini-input" id="bn-title" placeholder="예: 2026 2학기 기말고사" maxlength="60">
            <button class="btn small primary">＋ 게시판 만들기</button>
          </form>
        </div>
        <div class="panel">
          <div class="qa-admin-top">
            <h3 style="margin:0">💬 학생 질문</h3>
            <select class="select" id="qb"><option value="">모든 게시판</option>${boards.map(b => `<option value="${esc(b.id)}" ${b.id === S.board ? 'selected' : ''}>${esc(bName(b.id))}</option>`).join('')}</select>
          </div>
          <div class="pills" id="qst" style="margin:12px 0">${Object.entries(STATUS).map(([k, v]) => `<button class="pill ${k === S.status ? 'active' : ''}" data-st2="${k}">${v} <b>${cnt(k)}</b></button>`).join('')}</div>
          <div id="qrows">${rows.length ? rows.map(qRow).join('') : '<div class="empty">해당하는 질문이 없어요.</div>'}</div>
        </div>`;
      wire();
      loadQnaImages(body, { pw });
    };
    const qRow = (q) => {
      const st = stOf(q);
      return `
        <div class="qa-admin" data-qid="${esc(q.id)}">
          <div class="qa-meta"><span class="st ${st}">${STATUS[st]}</span><b>${esc(q.sid)} ${esc(q.name)}</b><span>${esc(bName(q.boardId))}</span><span>${fmtTime(q.createdAt)}</span>${q.code ? `<span class="code">번호 ${esc(q.code)}</span>` : ''}</div>
          <h4>${esc(q.title || '(제목 없음)')}</h4>
          ${q.body ? `<p>${multiline(q.body)}</p>` : ''}${imgSlots(q, 'q', q.images)}
          <div class="qa-answer edit">
            <div class="qa-a-head">🧑‍🏫 답변 ${q.answeredAt ? `<span class="edit-hint">${fmtTime(q.answeredAt)} 저장</span>` : ''}</div>
            <textarea class="input" data-ans rows="4" placeholder="답변을 적어 주세요">${esc(q.answer)}</textarea>
            <div class="qa-imgs">
              ${Array.from({ length: q.answerImages }, (_, k) => `<span class="qa-img thumb keep" data-keep="${k}"><span data-qimg="${q.id}/a/${k}">불러오는 중…</span><button type="button" class="x-btn" data-unkeep="${k}" title="사진 빼기">✕</button></span>`).join('')}
              <span class="new-imgs"></span>
              <button type="button" class="add-slot qa-add" data-act="img">🖼 답변 사진</button>
            </div>
            <div class="qa-actions">
              <button type="button" class="btn primary small" data-act="save">💾 답변 저장</button>
              ${q.public ? '<button type="button" class="btn small" data-act="unpub">🔒 공개 취소</button>'
                : `<button type="button" class="btn small pub-btn" data-act="pub" ${q.answeredAt ? '' : 'disabled title="답변을 먼저 저장해 주세요"'}>🌐 전체 공개</button>`}
              <span style="flex:1"></span>
              <button type="button" class="btn small danger" data-act="del">🗑 질문 지우기</button>
            </div>
          </div>
        </div>`;
    };
    const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (err) { toast(err.message || '실패했어요'); btn.disabled = false; } };
    function wire() {
      if ($('#qlogout')) $('#qlogout').onclick = () => { sessionStorage.removeItem(PWK); adminQna(body); };
      $('#qb').onchange = (e) => { S.board = e.target.value; drawAll(); };
      $('#qst').onclick = (e) => { const b = e.target.closest('[data-st2]'); if (b) { S.status = b.dataset.st2; drawAll(); } };
      // 게시판 고치기
      body.querySelectorAll('.board-row[data-bid]').forEach(row => {
        const id = row.dataset.bid, b = boards.find(x => x.id === id);
        const save = async () => {
          const title = row.querySelector('[data-bf="title"]').value.trim(), grade = row.querySelector('[data-bf="grade"]').value;
          if (title === b.title && grade === b.grade) return;
          try { await A('adminBoardSave', { board: { id, title, grade } }); b.title = title || '새 게시판'; b.grade = grade; savedFlash(); } catch (err) { toast(err.message); }
        };
        row.querySelector('[data-bf="grade"]').onchange = save;
        row.querySelector('[data-bf="title"]').onchange = save;
        row.querySelectorAll('[data-bact]').forEach(btn => (btn.onclick = () => busy(btn, async () => {
          const act = btn.dataset.bact;
          if (act === 'del') {
            if (!confirm(`‘${b.title}’ 게시판을 지울까요?`)) { btn.disabled = false; return; }
            await A('adminBoardDelete', { id }); toast('지웠어요');
          } else await A('adminBoardMove', { id, dir: act === 'up' ? -1 : 1 });
          adminQna(body);
        })));
      });
      $('#bnew').onsubmit = (e) => {
        e.preventDefault();
        const title = $('#bn-title').value.trim(); if (!title) return toast('게시판 이름을 적어 주세요');
        busy(e.submitter || $('#bnew button'), async () => { await A('adminBoardSave', { board: { title, grade: $('#bn-grade').value } }); toast('게시판을 만들었어요'); adminQna(body); });
      };
      // 질문마다
      body.querySelectorAll('.qa-admin').forEach(box => {
        const q = list.find(x => x.id === box.dataset.qid), added = [];
        const keep = new Set(Array.from({ length: q.answerImages }, (_, k) => k));
        const drawNew = () => {
          box.querySelector('.new-imgs').innerHTML = added.map((src, k) => `<span class="qa-img thumb"><img src="${esc(src)}" alt=""><button type="button" class="x-btn" data-rmnew="${k}">✕</button></span>`).join('');
          box.querySelectorAll('[data-rmnew]').forEach(b => (b.onclick = () => { added.splice(Number(b.dataset.rmnew), 1); drawNew(); }));
        };
        box.querySelectorAll('[data-unkeep]').forEach(b => (b.onclick = () => { keep.delete(Number(b.dataset.unkeep)); b.parentElement.remove(); }));
        const replace = (nq) => { list[list.indexOf(q)] = nq; drawAll(); };
        box.querySelectorAll('[data-act]').forEach(btn => (btn.onclick = () => {
          const act = btn.dataset.act;
          if (act === 'img') return (async () => {
            if (keep.size + added.length >= 3) return toast('답변 사진은 3장까지예요');
            const file = await pickImage(); if (!file) return;
            try { added.push(Store.fb ? await resizeImage(file, 1200, 0.72) : await resizeImage(file, 1600)); drawNew(); } catch (e) { toast(e.message); }
          })();
          busy(btn, async () => {
            if (act === 'save') { replace(await A('adminAnswer', { qid: q.id, answer: box.querySelector('[data-ans]').value, keep: [...keep], images: added })); toast('답변을 저장했어요. 학생은 확인 번호로 볼 수 있어요.'); }
            if (act === 'pub' || act === 'unpub') {
              const text = box.querySelector('[data-ans]').value.trim();
              if (act === 'pub' && (text !== String(q.answer || '').trim() || added.length || keep.size !== q.answerImages) && !confirm('저장하지 않은 답변 수정이 있어요. 저장된 답변으로 공개할까요?')) { btn.disabled = false; return; }
              replace(await A('adminPublic', { qid: q.id, public: act === 'pub' }));
              toast(act === 'pub' ? '전체 공개했어요. 학번·이름은 보이지 않아요.' : '비공개로 바꿨어요');
            }
            if (act === 'del') {
              if (!confirm('이 질문을 지울까요? 사진도 함께 지워지고 되돌릴 수 없어요.')) { btn.disabled = false; return; }
              await A('adminDelete', { qid: q.id }); list = list.filter(x => x !== q); drawAll(); toast('지웠어요');
            }
          });
        }));
      });
    }
    drawAll();
  }

  /* ---------- 편집 모드 클릭 처리 (한 곳에서 받기) ---------- */
  app.addEventListener('click', (e) => {
    if (!editing()) return;
    const t = e.target.closest('[data-h],[data-st],[data-ct],[data-he],[data-qe]');
    if (!t || t.closest('.is-editing') || t.disabled) return;
    if (t.tagName === 'SELECT' || t.tagName === 'INPUT') return;
    e.preventDefault();
    if (location.hash.startsWith('#/quiz/')) quizEditClick(t); else homeEditClick(t);
  });
  app.addEventListener('change', (e) => {
    if (!editing()) return;
    const t = e.target.closest('[data-ct]'); if (t) homeEditChange(t);
  });

  /* ---------- 시작 ---------- */
  window.addEventListener('hashchange', route);
  // 서버 저장 상태를 관리자 막대에 보여 줍니다.
  let saveState = { s: 'saved', msg: '' };
  function showSaveState() {
    const el = $('#ab-save'); if (!el) return;
    const { s, msg } = saveState;
    el.className = 'ab-save ' + s;
    el.textContent = s === 'saving' ? '☁️ 저장 중…' : s === 'error' ? '⚠️ 저장 안 됨' : '☁️ 저장됨';
    el.title = msg || '';
  }
  Store.init({
    onSaveState: (s, msg) => { saveState = { s, msg }; showSaveState(); if (s === 'error') toast(msg, 7000); },
    // 다른 기기에서 고친 새 내용이 서버에서 오면 다시 그림 (고치는 중이면 건너뜀)
    onRemote: async () => { await refresh(); if (!app.querySelector('.is-editing') && !location.hash.startsWith('#/admin')) rerender(); },
  }).then(refresh).then(route).then(loadServerMaterials);
})();
