/* 지구과학 수업실: 화면 그리기와 동작 */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KIND_LABEL = { link: '시뮬레이션', file: '자료', quiz: '문제' };

  // 제목에서 *별표*로 감싼 부분은 형광펜으로 강조합니다.
  const plainTitle = (t) => String(t ?? '').replace(/\*/g, '');
  const titleHTML = (t) => esc(t).replace(/\*([^*]+)\*/g, '<mark class="hl">$1</mark>');

  let config, items;
  const filter = { q: '', unit: '전체', subject: '전체' };

  /* ---------- 공통 도구 ---------- */
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2200);
  }
  function openModal(html) {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-box">${html}</div>`;
    m.hidden = false;
    m.onclick = (e) => { if (e.target === m) closeModal(); };
    return m.firstElementChild;
  }
  function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; }
  const sectionById = (id) => config.sections.find(s => s.id === id);

  async function refresh() {
    [config, items] = await Promise.all([Store.getConfig(), Store.getItems()]);
    document.title = plainTitle(config.title);
    $('#brand-name').textContent = plainTitle(config.title);
    $('#topnav').innerHTML = config.sections.map(s => `<a href="#/s/${s.id}" data-sec="${s.id}">${esc(s.name)}</a>`).join('');
    $('#mode-note').textContent = Store.mode === 'preview' ? '미리보기 모드: 데이터가 이 브라우저에만 저장됩니다' : '';
  }

  /* ---------- 라우터 ---------- */
  async function route() {
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    closeModal();
    document.querySelectorAll('#topnav a').forEach(a => a.classList.toggle('active', parts[0] === 's' && a.dataset.sec === parts[1]));
    window.scrollTo(0, 0);
    if (parts[0] === 'quiz') return renderQuiz(parts[1]);
    if (parts[0] === 'admin') return renderAdmin(parts[1] || 'content');
    return renderHome(parts[0] === 's' ? parts[1] : null);
  }

  /* =====================================================
   * 첫 화면: 메뉴 탭 + 검색·필터 + 카드
   * ===================================================== */
  function renderHome(secId) {
    const sec = sectionById(secId) || config.sections[0];
    if (!sec) { app.innerHTML = `<div class="empty" style="margin-top:40px">관리자 화면에서 메뉴를 먼저 만들어 주세요.</div>`; return; }
    const count = (id) => items.filter(i => i.section === id).length;
    if (!config.units.includes(filter.unit)) filter.unit = '전체';
    if (!config.subjects.includes(filter.subject)) filter.subject = '전체';

    app.innerHTML = `
      <section class="hero">
        <h1>${titleHTML(config.title)}</h1>
        <p>${esc(config.subtitle)}</p>
      </section>
      <div class="section-tabs" role="tablist">
        ${config.sections.map(s => `
          <button class="section-tab ${s.id === sec.id ? 'active' : ''}" data-sec="${s.id}" role="tab">
            <span>${esc(s.icon)}</span>${esc(s.name)}<span class="count">${count(s.id)}</span>
          </button>`).join('')}
      </div>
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
      </div>
      <div class="grid" id="grid"></div>`;

    const drawGrid = () => {
      const q = filter.q.trim().toLowerCase();
      const list = items.filter(i => i.section === sec.id
        && (filter.unit === '전체' || i.unit === filter.unit)
        && (filter.subject === '전체' || (i.subjects || []).includes(filter.subject))
        && (!q || (i.title + ' ' + i.desc).toLowerCase().includes(q)));
      $('#grid').innerHTML = list.length ? list.map(i => cardHTML(i, sec)).join('')
        : `<div class="empty" style="grid-column:1/-1">${items.some(i => i.section === sec.id) ? '조건에 맞는 항목이 없어요.' : '아직 올라온 항목이 없어요.'}</div>`;
    };
    drawGrid();

    app.querySelectorAll('.section-tab').forEach(b => b.onclick = () => (location.hash = `#/s/${b.dataset.sec}`));
    $('#q').oninput = (e) => { filter.q = e.target.value; drawGrid(); };
    $('#subject').onchange = (e) => { filter.subject = e.target.value; drawGrid(); };
    $('#units').onclick = (e) => {
      const b = e.target.closest('.pill'); if (!b) return;
      filter.unit = b.dataset.unit;
      $('#units').querySelectorAll('.pill').forEach(p => p.classList.toggle('active', p === b));
      drawGrid();
    };
  }

  function cardHTML(i, sec) {
    let href = '', ext = false, foot = '', badge = KIND_LABEL[sec.kind];
    if (sec.kind === 'quiz') {
      href = `#/quiz/${i.id}`; foot = `문제 풀기 · ${(i.questions || []).length}문항`;
    } else if (i.url) {
      href = i.url; ext = true; foot = sec.kind === 'file' ? '자료 열기' : '시뮬레이션 열기';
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

  /* =====================================================
   * 문제 풀기
   * ===================================================== */
  const normalize = (s) => String(s ?? '').replace(/\s+/g, '').toLowerCase();
  const isCorrect = (q, a) => q.type === 'mc'
    ? Number(a) === Number(q.answer)
    : [q.answer, ...(q.accept || [])].some(x => normalize(x) && normalize(x) === normalize(a));

  async function renderQuiz(id) {
    const quiz = items.find(i => i.id === id);
    if (!quiz) { app.innerHTML = `<div class="empty" style="margin-top:40px">문제집을 찾을 수 없어요. <a href="#/">처음으로</a></div>`; return; }
    const sec = sectionById(quiz.section);
    const me = JSON.parse(localStorage.getItem('esr-student') || '{}');
    const qs = quiz.questions || [];

    app.innerHTML = `
      <div class="narrow">
        <div class="page-head">
          <a class="back" href="#/s/${quiz.section}">← ${esc(sec?.name || '목록')}</a>
        </div>
        <div class="panel">
          <div style="display:flex;gap:14px;align-items:center;margin-bottom:6px">
            <div class="card-icon" style="background:var(--quiz-soft)">${esc(quiz.icon || '✏️')}</div>
            <div><h2 style="margin:0;font-size:24px">${esc(quiz.title)}</h2>
            <div style="color:var(--ink-3);font-size:14px">${esc(quiz.unit || '')} · ${qs.length}문항</div></div>
          </div>
          <p style="color:var(--ink-2);margin:8px 0 0">${esc(quiz.desc)}</p>
        </div>
        <div id="score"></div>
        <form class="panel" id="quiz-form" novalidate>
          <div class="row">
            <div class="field"><label for="sid">학번</label><input class="input" id="sid" inputmode="numeric" placeholder="예: 10203" value="${esc(me.sid)}" required></div>
            <div class="field"><label for="sname">이름</label><input class="input" id="sname" placeholder="이름" value="${esc(me.name)}" required></div>
          </div>
          ${qs.map((q, n) => `
            <div class="q" data-n="${n}">
              <div class="q-title"><span class="q-num">${n + 1}</span><span>${esc(q.text)}</span></div>
              ${q.type === 'mc'
                ? q.choices.map((c, k) => `<label class="choice" data-k="${k}"><input type="radio" name="q${n}" value="${k}"><span>${esc(c)}</span></label>`).join('')
                : `<input class="input" name="q${n}" placeholder="답을 입력하세요" autocomplete="off">`}
              <div class="explain-slot"></div>
            </div>`).join('')}
          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
            <button class="btn primary" type="submit" id="submit-btn">제출하고 채점하기</button>
          </div>
        </form>
      </div>`;

    $('#quiz-form').onsubmit = async (e) => {
      e.preventDefault();
      const form = e.target;
      const sid = $('#sid').value.trim(), name = $('#sname').value.trim();
      if (!sid || !name) { toast('학번과 이름을 입력해 주세요'); (sid ? $('#sname') : $('#sid')).focus(); return; }
      const answers = qs.map((q, n) => q.type === 'mc' ? (form.querySelector(`input[name=q${n}]:checked`)?.value ?? '') : form.elements[`q${n}`].value.trim());
      const blanks = answers.filter(a => a === '').length;
      if (blanks && !confirm(`아직 풀지 않은 문제가 ${blanks}개 있어요. 그래도 제출할까요?`)) return;
      localStorage.setItem('esr-student', JSON.stringify({ sid, name }));

      let score = 0;
      qs.forEach((q, n) => {
        const ok = answers[n] !== '' && isCorrect(q, answers[n]);
        if (ok) score++;
        const box = form.querySelector(`.q[data-n="${n}"]`);
        if (q.type === 'mc') {
          box.querySelectorAll('.choice').forEach(c => {
            const k = Number(c.dataset.k);
            if (k === Number(q.answer)) c.classList.add('correct');
            else if (String(k) === answers[n]) c.classList.add('wrong');
          });
        }
        box.querySelector('.explain-slot').innerHTML = `<div class="explain">${ok ? '<b class="ok">정답</b>' : '<b class="no">오답</b>'}
          ${q.type === 'short' ? ` · 정답: <b>${esc(q.answer)}</b>` : ''}${q.explain ? `<br>${esc(q.explain)}` : ''}</div>`;
      });
      form.querySelectorAll('input').forEach(i => (i.disabled = true));
      $('#submit-btn').outerHTML = `<button class="btn" type="button" id="retry">다시 풀기</button>`;
      $('#retry').onclick = () => renderQuiz(id);
      $('#score').innerHTML = `<div class="panel score-box"><div class="big">${score} / ${qs.length}</div>
        <div style="margin-top:6px;color:var(--ink-2)">${esc(name)} 학생, 아래에서 해설을 확인해 보세요.</div></div>`;
      window.scrollTo({ top: 0, behavior: 'smooth' });

      try {
        await Store.submitResult({ quizId: quiz.id, quizTitle: quiz.title, sid, name, score, total: qs.length, answers });
      } catch (err) { toast('결과 저장에 실패했어요. 선생님께 알려 주세요.'); }
    };
  }

  /* =====================================================
   * 관리자 화면
   * ===================================================== */
  async function renderAdmin(tab) {
    if (sessionStorage.getItem('esr-admin') !== '1') return renderLogin();
    const tabs = { content: '콘텐츠 관리', settings: '메뉴·사이트 설정', results: '학생 결과' };
    app.innerHTML = `
      <div class="page-head"><h2>관리자</h2>
        <a class="btn small" href="#/">사이트 보기</a>
        <button class="btn small" id="logout">로그아웃</button></div>
      <div class="admin-tabs">${Object.entries(tabs).map(([k, v]) =>
        `<a class="pill ${k === tab ? 'active' : ''}" href="#/admin/${k}" style="text-decoration:none">${v}</a>`).join('')}</div>
      <div id="admin-body"></div>`;
    $('#logout').onclick = () => { sessionStorage.removeItem('esr-admin'); location.hash = '#/'; };
    if (tab === 'settings') return adminSettings();
    if (tab === 'results') return adminResults();
    return adminContent();
  }

  function renderLogin() {
    app.innerHTML = `
      <div class="narrow" style="max-width:420px">
        <div class="page-head"><h2>관리자 로그인</h2></div>
        <form class="panel" id="login">
          <div class="field"><label for="pw">비밀번호</label><input class="input" type="password" id="pw" autocomplete="current-password" autofocus></div>
          ${Store.mode === 'preview' ? '<p class="hint" style="color:var(--ink-3);font-size:13px;margin-top:-4px">미리보기 모드의 처음 비밀번호는 1234 입니다. 설정에서 바꿀 수 있어요.</p>' : ''}
          <button class="btn primary" style="width:100%">들어가기</button>
        </form>
      </div>`;
    $('#login').onsubmit = async (e) => {
      e.preventDefault();
      if (await Store.checkAdmin($('#pw').value)) { sessionStorage.setItem('esr-admin', '1'); route(); }
      else { toast('비밀번호가 맞지 않아요'); $('#pw').select(); }
    };
  }

  /* ----- 콘텐츠 관리 ----- */
  let adminSec = null;
  function adminContent() {
    if (!sectionById(adminSec)) adminSec = config.sections[0]?.id;
    const body = $('#admin-body');
    if (!adminSec) { body.innerHTML = `<div class="empty">먼저 ‘메뉴·사이트 설정’에서 메뉴를 만들어 주세요.</div>`; return; }
    const sec = sectionById(adminSec);
    const list = items.filter(i => i.section === sec.id);
    body.innerHTML = `
      <div class="section-tabs">${config.sections.map(s =>
        `<button class="section-tab ${s.id === sec.id ? 'active' : ''}" data-sec="${s.id}">${esc(s.icon)} ${esc(s.name)}</button>`).join('')}</div>
      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <b>${esc(sec.name)} · ${list.length}개</b>
          <button class="btn primary small" id="add">+ 새로 추가</button>
        </div>
        ${list.length ? list.map((i, n) => `
          <div class="list-item">
            <div class="card-icon" style="width:40px;height:40px;font-size:20px;background:#f0f2f7">${esc(i.icon || sec.icon)}</div>
            <div class="grow"><b>${esc(i.title)}</b><small>${esc(i.unit || '단원 없음')}${sec.kind === 'quiz' ? ` · ${(i.questions || []).length}문항` : (i.url ? '' : ' · 링크 없음(준비 중)')}</small></div>
            <div class="list-actions">
              <button class="btn small" data-act="up" data-id="${i.id}" ${n === 0 ? 'disabled' : ''} aria-label="위로">↑</button>
              <button class="btn small" data-act="down" data-id="${i.id}" ${n === list.length - 1 ? 'disabled' : ''} aria-label="아래로">↓</button>
              <button class="btn small" data-act="edit" data-id="${i.id}">수정</button>
              <button class="btn small danger" data-act="del" data-id="${i.id}">삭제</button>
            </div>
          </div>`).join('') : '<div class="empty">아직 항목이 없어요. ‘새로 추가’를 눌러 보세요.</div>'}
      </div>`;
    body.querySelectorAll('.section-tab').forEach(b => b.onclick = () => { adminSec = b.dataset.sec; adminContent(); });
    $('#add').onclick = () => editItem({ section: sec.id, icon: '', title: '', desc: '', unit: '', subjects: [], url: '', fileType: 'PDF', questions: [] });
    body.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
      const id = b.dataset.id, act = b.dataset.act;
      if (act === 'edit') return editItem(items.find(i => i.id === id));
      if (act === 'del') { if (!confirm('정말 삭제할까요? 되돌릴 수 없어요.')) return; await Store.deleteItem(id); toast('삭제했어요'); }
      if (act === 'up') await Store.moveItem(id, -1);
      if (act === 'down') await Store.moveItem(id, 1);
      await refresh(); adminContent();
    });
  }

  function editItem(orig) {
    const item = structuredClone(orig);
    const sec = sectionById(item.section);
    item.questions = item.questions || [];
    const box = openModal(`
      <h3>${item.id ? '수정하기' : '새로 추가'} · ${esc(sec.name)}</h3>
      <div class="row">
        <div class="field" style="flex:0 0 90px"><label>아이콘</label><input class="input" data-f="icon" value="${esc(item.icon)}" placeholder="${esc(sec.icon)}" maxlength="4" style="text-align:center;font-size:20px"></div>
        <div class="field"><label>제목</label><input class="input" data-f="title" value="${esc(item.title)}"></div>
      </div>
      <div class="field"><label>설명</label><textarea class="input" data-f="desc" rows="2">${esc(item.desc)}</textarea></div>
      <div class="row">
        <div class="field"><label>단원</label><select class="input" data-f="unit">
          <option value="">(없음)</option>${config.units.map(u => `<option ${u === item.unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></div>
        <div class="field"><label>과목</label><div class="pills" id="subj">${config.subjects.map(s =>
          `<label class="pill ${item.subjects.includes(s) ? 'active' : ''}"><input type="checkbox" value="${esc(s)}" ${item.subjects.includes(s) ? 'checked' : ''} hidden>${esc(s)}</label>`).join('')}</div></div>
      </div>
      ${sec.kind === 'link' ? `
        <div class="field"><label>시뮬레이션 주소</label><input class="input" data-f="url" value="${esc(item.url)}" placeholder="https://...">
          <span class="hint">비워 두면 ‘준비 중’으로 표시돼요.</span></div>` : ''}
      ${sec.kind === 'file' ? `
        <div class="row">
          <div class="field" style="flex:0 0 120px"><label>파일 종류</label><select class="input" data-f="fileType">
            ${['PDF', 'HWP', 'PPT', '영상', '링크', '기타'].map(t => `<option ${t === item.fileType ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <div class="field"><label>파일 링크</label><input class="input" data-f="url" value="${esc(item.url)}" placeholder="구글 드라이브 공유 링크">
            <span class="hint">지금은 링크를 붙여 넣어요. 구글 시트 연결 후에는 파일을 바로 올릴 수 있게 바꿀 예정이에요.</span></div>
        </div>` : ''}
      ${sec.kind === 'quiz' ? `<div class="field"><label>문항</label><div id="qlist"></div>
        <button class="btn small" id="addq" type="button">+ 문항 추가</button></div>` : ''}
      <div class="modal-actions"><button class="btn" id="cancel">취소</button><button class="btn primary" id="save">저장</button></div>`);

    box.addEventListener('input', (e) => { const f = e.target.dataset.f; if (f) item[f] = e.target.value; });
    $('#subj', box).onchange = (e) => {
      e.target.parentElement.classList.toggle('active', e.target.checked);
      item.subjects = [...box.querySelectorAll('#subj input:checked')].map(i => i.value);
    };

    if (sec.kind === 'quiz') {
      const drawQs = () => {
        $('#qlist', box).innerHTML = item.questions.map((q, n) => `
          <div class="q-edit" data-n="${n}">
            <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">
              <b>${n + 1}번</b>
              <select class="input" data-q="type" style="width:auto"><option value="mc" ${q.type === 'mc' ? 'selected' : ''}>객관식</option><option value="short" ${q.type === 'short' ? 'selected' : ''}>단답형</option></select>
              <span style="flex:1"></span>
              <button class="btn small danger" data-qact="del" type="button">문항 삭제</button>
            </div>
            <textarea class="input" data-q="text" rows="2" placeholder="문제">${esc(q.text)}</textarea>
            ${q.type === 'mc' ? `
              <div style="margin-top:8px">${q.choices.map((c, k) => `
                <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
                  <input type="radio" name="ans${n}" data-q="answer" value="${k}" ${Number(q.answer) === k ? 'checked' : ''} title="정답으로 지정" style="width:18px;height:18px">
                  <input class="input" data-choice="${k}" value="${esc(c)}" placeholder="보기 ${k + 1}">
                  <button class="btn small" data-qact="delc" data-k="${k}" type="button" ${q.choices.length <= 2 ? 'disabled' : ''}>✕</button>
                </div>`).join('')}
                <button class="btn small" data-qact="addc" type="button">+ 보기</button>
                <span class="hint" style="font-size:13px;color:var(--ink-3)"> 왼쪽 동그라미 = 정답</span>
              </div>` : `
              <div class="row" style="margin-top:8px">
                <input class="input" data-q="answer" value="${esc(q.answer)}" placeholder="정답">
                <input class="input" data-q="accept" value="${esc((q.accept || []).join(', '))}" placeholder="함께 인정할 답 (쉼표로 구분)">
              </div>`}
            <textarea class="input" data-q="explain" rows="2" placeholder="해설 (제출 후 학생에게 보여요)" style="margin-top:8px">${esc(q.explain)}</textarea>
          </div>`).join('') || '<div class="hint" style="color:var(--ink-3);margin-bottom:8px">아직 문항이 없어요.</div>';
      };
      drawQs();
      const qOf = (el) => item.questions[Number(el.closest('.q-edit').dataset.n)];
      $('#qlist', box).addEventListener('input', (e) => {
        const t = e.target; if (!t.closest('.q-edit')) return;
        const q = qOf(t);
        if (t.dataset.choice !== undefined) q.choices[Number(t.dataset.choice)] = t.value;
        else if (t.dataset.q === 'accept') q.accept = t.value.split(',').map(s => s.trim()).filter(Boolean);
        else if (t.dataset.q === 'answer') q.answer = q.type === 'mc' ? Number(t.value) : t.value;
        else if (t.dataset.q && t.dataset.q !== 'type') q[t.dataset.q] = t.value;
      });
      $('#qlist', box).addEventListener('change', (e) => {
        const t = e.target;
        if (t.dataset.q === 'answer') qOf(t).answer = Number(t.value);
        if (t.dataset.q === 'type') {
          const q = qOf(t); q.type = t.value;
          if (q.type === 'mc') { q.choices = q.choices?.length ? q.choices : ['', '', '', '']; q.answer = 0; }
          else { q.answer = ''; q.accept = []; }
          drawQs();
        }
      });
      $('#qlist', box).addEventListener('click', (e) => {
        const b = e.target.closest('[data-qact]'); if (!b) return;
        const n = Number(b.closest('.q-edit').dataset.n), q = item.questions[n];
        if (b.dataset.qact === 'del') item.questions.splice(n, 1);
        if (b.dataset.qact === 'addc') q.choices.push('');
        if (b.dataset.qact === 'delc') {
          const k = Number(b.dataset.k); q.choices.splice(k, 1);
          if (q.answer >= q.choices.length || q.answer === k) q.answer = 0; else if (q.answer > k) q.answer--;
        }
        drawQs();
      });
      $('#addq', box).onclick = () => { item.questions.push({ type: 'mc', text: '', choices: ['', '', '', ''], answer: 0, explain: '' }); drawQs(); };
    }

    $('#cancel', box).onclick = closeModal;
    $('#save', box).onclick = async () => {
      if (!item.title.trim()) { toast('제목을 입력해 주세요'); return; }
      if (sec.kind !== 'quiz') delete item.questions;
      await Store.saveItem(item);
      closeModal(); toast('저장했어요');
      await refresh(); adminContent();
    };
  }

  /* ----- 메뉴·사이트 설정 ----- */
  function adminSettings() {
    const cfg = structuredClone(config);
    const body = $('#admin-body');
    const KINDS = { link: '시뮬레이션형 (링크 카드)', file: '자료형 (파일 카드)', quiz: '문제형 (문제 풀이)' };
    const draw = () => {
      body.innerHTML = `
        <div class="panel">
          <h3 style="margin-top:0">사이트 이름과 소개</h3>
          <div class="field"><label>사이트 이름</label><input class="input" id="c-title" value="${esc(cfg.title)}">
            <span class="hint">*별표*로 감싼 부분은 큰 제목에서 형광펜으로 강조돼요. 예: 재학쌤의 *독한 지구과학 공부방*</span></div>
          <div class="field"><label>소개 문구</label><textarea class="input" id="c-sub" rows="2">${esc(cfg.subtitle)}</textarea></div>
        </div>
        <div class="panel">
          <h3 style="margin-top:0">메뉴 (첫 화면 탭)</h3>
          <p class="hint" style="color:var(--ink-3);font-size:14px;margin-top:-6px">이름·아이콘·순서를 자유롭게 바꾸고, 새 메뉴를 만들 수 있어요. 메뉴 종류는 카드가 어떻게 동작할지 정해요.</p>
          ${cfg.sections.map((s, n) => `
            <div class="list-item" data-n="${n}">
              <input class="input" data-s="icon" value="${esc(s.icon)}" maxlength="4" style="width:56px;text-align:center;font-size:18px">
              <input class="input grow" data-s="name" value="${esc(s.name)}">
              <small style="color:var(--ink-3);white-space:nowrap" class="kind-label">${KINDS[s.kind]}</small>
              <div class="list-actions">
                <button class="btn small" data-sact="up" ${n === 0 ? 'disabled' : ''}>↑</button>
                <button class="btn small" data-sact="down" ${n === cfg.sections.length - 1 ? 'disabled' : ''}>↓</button>
                <button class="btn small danger" data-sact="del">삭제</button>
              </div>
            </div>`).join('')}
          <div class="row" style="margin-top:12px;align-items:center">
            <select class="input" id="new-kind" style="flex:0 1 240px">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
            <button class="btn small" id="add-sec" style="flex:0 0 auto">+ 메뉴 추가</button>
          </div>
        </div>
        <div class="panel">
          <h3 style="margin-top:0">단원과 과목 (필터)</h3>
          <div class="row">
            <div class="field"><label>단원 (한 줄에 하나)</label><textarea class="input" id="c-units" rows="5">${esc(cfg.units.join('\n'))}</textarea></div>
            <div class="field"><label>과목 (한 줄에 하나)</label><textarea class="input" id="c-subjects" rows="5">${esc(cfg.subjects.join('\n'))}</textarea></div>
          </div>
        </div>
        ${Store.mode === 'preview' ? `<div class="panel">
          <h3 style="margin-top:0">관리자 비밀번호 (미리보기 모드)</h3>
          <div class="field"><input class="input" id="c-pw" type="text" value="${esc(cfg.adminPassword)}" style="max-width:240px">
          <span class="hint">구글 시트를 연결하면 비밀번호는 시트 쪽에서 관리하게 바뀌어요.</span></div>
          <button class="btn small danger" id="reset">모든 데이터 예시로 되돌리기</button>
        </div>` : ''}
        <div style="position:sticky;bottom:12px;display:flex;justify-content:flex-end">
          <button class="btn primary" id="save-cfg">설정 저장</button></div>`;

      body.querySelectorAll('[data-s]').forEach(inp => inp.oninput = () => {
        cfg.sections[Number(inp.closest('.list-item').dataset.n)][inp.dataset.s] = inp.value;
      });
      body.querySelectorAll('[data-sact]').forEach(b => b.onclick = () => {
        const n = Number(b.closest('.list-item').dataset.n), a = b.dataset.sact, S = cfg.sections;
        if (a === 'up') [S[n - 1], S[n]] = [S[n], S[n - 1]];
        if (a === 'down') [S[n + 1], S[n]] = [S[n], S[n + 1]];
        if (a === 'del') {
          const used = items.filter(i => i.section === S[n].id).length;
          if (used) { toast(`이 메뉴에 항목이 ${used}개 있어요. 먼저 항목을 지워 주세요.`); return; }
          S.splice(n, 1);
        }
        keepTop(); draw();
      });
      $('#add-sec').onclick = () => {
        const kind = $('#new-kind').value;
        cfg.sections.push({ id: 'sec' + Math.random().toString(36).slice(2, 7), name: '새 메뉴', icon: { link: '🔭', file: '📂', quiz: '✏️' }[kind], kind });
        keepTop(); draw();
      };
      $('#reset') && ($('#reset').onclick = async () => {
        if (!confirm('모든 항목·설정·학생 결과가 지워지고 처음 예시로 돌아가요. 계속할까요?')) return;
        await Store.resetAll(); await refresh(); toast('예시로 되돌렸어요'); adminSettings();
      });
      $('#save-cfg').onclick = async () => {
        keepTop();
        const lines = (v) => v.split('\n').map(s => s.trim()).filter(Boolean);
        if (cfg.sections.some(s => !s.name.trim())) { toast('메뉴 이름을 비워 둘 수 없어요'); return; }
        await Store.saveConfig({ ...cfg, units: lines(cfg.units.join('\n')), subjects: lines(cfg.subjects.join('\n')) });
        await refresh(); toast('설정을 저장했어요'); adminSettings();
      };
    };
    // 화면이 다시 그려져도 입력값이 남도록 상단 입력칸을 cfg에 반영
    const keepTop = () => {
      if (!$('#c-title')) return;
      cfg.title = $('#c-title').value; cfg.subtitle = $('#c-sub').value;
      cfg.units = $('#c-units').value.split('\n'); cfg.subjects = $('#c-subjects').value.split('\n');
      if ($('#c-pw')) cfg.adminPassword = $('#c-pw').value;
    };
    draw();
  }

  /* ----- 학생 결과 ----- */
  async function adminResults() {
    const results = (await Store.getResults()).reverse();
    const quizzes = [...new Map(results.map(r => [r.quizId, r.quizTitle])).entries()];
    const body = $('#admin-body');
    let sel = 'all';
    const draw = () => {
      const rows = results.filter(r => sel === 'all' || r.quizId === sel);
      const avg = rows.length ? (rows.reduce((a, r) => a + r.score / r.total, 0) / rows.length * 100).toFixed(0) : '-';
      body.innerHTML = `
        <div class="panel">
          <div class="toolbar" style="margin-bottom:12px">
            <select class="select" id="rq"><option value="all">전체 문제집</option>${quizzes.map(([id, t]) => `<option value="${id}" ${id === sel ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
            <span style="flex:1;color:var(--ink-2)">제출 ${rows.length}건 · 평균 정답률 ${avg}${rows.length ? '%' : ''}</span>
            <button class="btn small" id="csv" ${rows.length ? '' : 'disabled'}>엑셀(CSV) 내려받기</button>
            ${Store.mode === 'preview' ? '<button class="btn small danger" id="clear">결과 비우기</button>' : ''}
          </div>
          ${rows.length ? `<div class="table-wrap"><table class="results">
            <thead><tr><th>제출 시각</th><th>학번</th><th>이름</th><th>문제집</th><th>점수</th></tr></thead>
            <tbody>${rows.map(r => `<tr><td>${new Date(r.time).toLocaleString('ko-KR')}</td><td>${esc(r.sid)}</td><td>${esc(r.name)}</td><td>${esc(r.quizTitle)}</td><td><b>${r.score}</b> / ${r.total}</td></tr>`).join('')}</tbody>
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

  /* ---------- 시작 ---------- */
  window.addEventListener('hashchange', route);
  refresh().then(route);
})();
