/*
 * 질문방·수업자료 서버 연결 (같은 구글 Apps Script를 함께 씁니다)
 *
 * QNA_URL: 구글 Apps Script를 '웹 앱'으로 배포하고 받은 주소(https://script.google.com/macros/s/…/exec)를 넣어요.
 * 비어 있으면 학생 화면에 「준비 중」으로 보여요. (내 컴퓨터 미리보기에서는 시험용 가짜 서버로 동작해요)
 */
const QNA_URL = 'https://script.google.com/macros/s/AKfycbyOBIcsPWBTXoObljNWFn9q_rJpASZ-PG7fXFdgknvNdkOKc11i20Z4MutCOXxjTVX-/exec';

const QnaAPI = (() => {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(document.baseURI).hostname); // 시험 환경(dev/fb-test.html)도 내 컴퓨터로 봄
  // 내 컴퓨터에서 localStorage 'esr-mock' = '1' 이면 실제 서버 대신 가짜 서버로 시험해요.
  const forceMock = local && localStorage.getItem('esr-mock') === '1';
  const mode = forceMock ? 'mock' : QNA_URL ? 'server' : local ? 'mock' : 'off';

  async function remote(action, data) {
    const res = await fetch(QNA_URL, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 이 형식이어야 구글 서버가 바로 받아 줘요
      body: JSON.stringify({ action, ...data }),
    });
    const j = await res.json();
    if (!j.ok) { const e = new Error(j.error || '서버 오류'); e.auth = j.auth === false; throw e; }
    return j.data;
  }

  /* ----- 시험용 가짜 서버: 이 브라우저에만 저장 (실제 서버와 같은 규칙) ----- */
  const MKEY = 'esr-qna-mock';
  const MOCK_PW = '1234';
  const mdb = () => JSON.parse(localStorage.getItem(MKEY) || 'null') || {
    boards: [{ id: 'b1', title: '2026 2학기 기말고사', grade: '1학년', order: 1 }, { id: 'b2', title: '2026 2학기 기말고사', grade: '2학년', order: 2 }],
    questions: [], images: {} };
  const msave = (d) => localStorage.setItem(MKEY, JSON.stringify(d));
  const code6 = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
  const mid = () => Math.random().toString(36).slice(2, 12);
  const pub = (q) => ({ id: q.id, boardId: q.boardId, createdAt: q.createdAt, title: q.title, body: q.body, images: q.images.length,
    answer: q.answer, answerImages: q.answerImages.length, answeredAt: q.answeredAt, public: q.public });
  const adm = (q) => ({ ...pub(q), sid: q.sid, name: q.name, code: q.code });
  const fail = (msg, auth) => { const e = new Error(msg); if (auth) e.auth = true; throw e; };
  const matView = (m) => ({ id: m.id, title: m.title, unit: m.unit, subjects: m.subjects, desc: m.desc, icon: m.icon, size: m.size, createdAt: m.createdAt });
  const matFields = (s = {}) => ({ title: String(s.title || '').trim().slice(0, 80) || '학습지', unit: s.unit || '',
    subjects: Array.isArray(s.subjects) ? s.subjects : [], desc: String(s.desc || '').trim().slice(0, 300), icon: s.icon || '' });
  const putImgs = (d, list) => (list || []).map(src => { const id = mid(); d.images[id] = src; return id; });

  async function mock(action, r) {
    await new Promise(res => setTimeout(res, 250));
    const d = mdb();
    if (action.startsWith('admin') && r.pw !== MOCK_PW) fail('관리자 비밀번호가 맞지 않아요', true);
    const Q = (id) => d.questions.find(q => q.id === id) || fail('질문을 찾을 수 없어요');
    let out;
    switch (action) {
      case 'boards': out = [...d.boards].sort((a, b) => a.order - b.order).map(b => ({ ...b, publicCount: d.questions.filter(q => q.boardId === b.id && q.public).length })); break;
      case 'publicList': out = d.questions.filter(q => q.boardId === r.boardId && q.public).sort((a, b) => (b.answeredAt || b.createdAt) - (a.answeredAt || a.createdAt)).map(pub); break;
      case 'ask': {
        if (!d.boards.some(b => b.id === r.boardId)) fail('게시판을 찾을 수 없어요');
        if (!r.sid || !r.name) fail('학번과 이름을 적어 주세요');
        if ((r.images || []).length > 3) fail('사진은 3장까지 올릴 수 있어요');
        const q = { id: mid(), boardId: r.boardId, createdAt: Date.now(), sid: r.sid, name: r.name, title: r.title || '', body: r.body || '',
          images: putImgs(d, r.images), code: code6(), answer: '', answerImages: [], answeredAt: 0, public: false };
        d.questions.push(q); out = { id: q.id, code: q.code }; break;
      }
      case 'mine': {
        const codes = (r.codes || []).map(c => String(c).toUpperCase().trim());
        out = d.questions.filter(q => codes.includes(q.code)).map(q => ({ ...pub(q), code: q.code, boardTitle: (d.boards.find(b => b.id === q.boardId) || {}).title || '' })); break;
      }
      case 'image': {
        const q = Q(r.qid);
        if (!(q.public || (r.code && r.code.toUpperCase() === q.code) || r.pw === MOCK_PW)) fail('볼 수 없는 사진이에요');
        out = d.images[(r.kind === 'a' ? q.answerImages : q.images)[r.idx || 0]] || fail('사진이 없어요'); break;
      }
      case 'adminCheck': out = true; break;
      case 'adminBoardSave': {
        let b = d.boards.find(x => x.id === r.board.id);
        if (!b) { b = { id: mid(), order: Math.max(0, ...d.boards.map(x => x.order)) + 1 }; d.boards.push(b); }
        b.title = (r.board.title || '').trim() || '새 게시판'; b.grade = r.board.grade || ''; out = b.id; break;
      }
      case 'adminBoardMove': {
        const list = [...d.boards].sort((a, b) => a.order - b.order), i = list.findIndex(x => x.id === r.id), j = i + (r.dir < 0 ? -1 : 1);
        if (j >= 0 && j < list.length) { [list[i], list[j]] = [list[j], list[i]]; list.forEach((x, k) => (x.order = k + 1)); }
        out = true; break;
      }
      case 'adminBoardDelete': {
        const n = d.questions.filter(q => q.boardId === r.id).length;
        if (n) fail(`이 게시판에 질문이 ${n}개 있어요. 질문을 먼저 지워 주세요.`);
        d.boards = d.boards.filter(b => b.id !== r.id); out = true; break;
      }
      case 'adminList': out = d.questions.filter(q => !r.boardId || q.boardId === r.boardId).sort((a, b) => b.createdAt - a.createdAt).map(adm); break;
      case 'adminAnswer': {
        const q = Q(r.qid), keep = (r.keep || []).map(Number);
        q.answerImages = q.answerImages.filter((_, i) => keep.includes(i)).concat(putImgs(d, r.images));
        if (q.answerImages.length > 3) fail('답변 사진은 3장까지예요');
        q.answer = (r.answer || '').trim(); q.answeredAt = q.answer || q.answerImages.length ? Date.now() : 0;
        if (!q.answeredAt) q.public = false;
        out = adm(q); break;
      }
      case 'adminPublic': {
        const q = Q(r.qid);
        if (r.public && !q.answeredAt) fail('답변을 먼저 저장해 주세요');
        q.public = !!r.public; out = adm(q); break;
      }
      case 'adminDelete': d.questions = d.questions.filter(q => q.id !== r.qid); out = true; break;
      // 사이트 내용·문제 풀이 결과
      case 'site': out = { rev: d.siteRev || 0, data: d.site || null }; break;
      case 'adminSiteSave': {
        if (Number(r.baseRev) !== (d.siteRev || 0)) fail('CONFLICT');
        d.site = { config: r.data.config, items: r.data.items, added: r.data.added || [] }; d.siteRev = (d.siteRev || 0) + 1;
        out = { rev: d.siteRev }; break;
      }
      case 'quizSubmit': {
        if (!r.result || !r.result.sid || !r.result.name) fail('학번과 이름이 없어요');
        (d.results = d.results || []).push({ ...r.result, time: Date.now() }); out = true; break;
      }
      case 'adminResults': out = d.results || []; break;
      // 수업자료 학습지 (가짜 서버: PDF도 이 브라우저에 저장하므로 작은 파일만 돼요)
      case 'materials': out = (d.materials || []).map(matView); break;
      case 'materialFile': {
        const m = (d.materials || []).find(x => x.id === r.id) || fail('학습지를 찾을 수 없어요');
        out = { ...matView(m), data: d.files[m.id] }; break;
      }
      case 'adminMaterialAdd': {
        if (!/^JVBERi/.test(r.data || '')) fail('PDF 파일만 올릴 수 있어요'); // base64로 "%PDF"
        d.materials = d.materials || []; d.files = d.files || {};
        const m = { id: mid(), createdAt: Date.now(), size: Math.round((r.data.length * 3) / 4), ...matFields(r.material) };
        d.materials.unshift(m); d.files[m.id] = r.data; out = matView(m); break;
      }
      case 'adminMaterialSave': {
        const m = (d.materials || []).find(x => x.id === r.material.id) || fail('학습지를 찾을 수 없어요');
        Object.assign(m, matFields(r.material)); out = matView(m); break;
      }
      case 'adminMaterialMove': {
        const L = d.materials || [], i = L.findIndex(x => x.id === r.id), j = i + (r.dir < 0 ? -1 : 1);
        if (i >= 0 && j >= 0 && j < L.length) [L[i], L[j]] = [L[j], L[i]];
        out = true; break;
      }
      case 'adminMaterialDelete': d.materials = (d.materials || []).filter(x => x.id !== r.id); delete (d.files || {})[r.id]; out = true; break;
      default: fail('알 수 없는 요청이에요');
    }
    try { msave(d); } catch (e) { fail('미리보기(가짜 서버)에는 큰 파일을 저장할 수 없어요. 실제 서버에서는 20MB까지 돼요.'); }
    return JSON.parse(JSON.stringify(out));
  }

  // 예전 서버(구글 Apps Script): 학습지 PDF는 계속 여기에 저장해요.
  const old = (action, data = {}) => (mode === 'server' ? remote(action, data) : mode === 'mock' ? mock(action, data) : Promise.reject(new Error('질문방이 아직 준비 중이에요')));
  // 질문방은 Firebase로 옮겼어요. (js/fb.js) Firebase를 못 불러온 경우에만 예전 서버로.
  const FB_ACTIONS = ['boards', 'publicList', 'ask', 'mine', 'image', 'adminBoardSave', 'adminBoardMove', 'adminBoardDelete',
    'adminList', 'adminAnswer', 'adminPublic', 'adminDelete'];
  const call = (action, data = {}) => (window.FB && FB_ACTIONS.includes(action) ? window.FB.qna(action, data) : old(action, data));

  /* 사진은 한 번 받으면 기억해 둡니다 */
  const imgCache = new Map();
  async function image(qid, kind, idx, extra = {}) {
    const key = `${qid}/${kind}/${idx}`;
    if (!imgCache.has(key)) imgCache.set(key, call('image', { qid, kind, idx, ...extra }).catch(e => { imgCache.delete(key); throw e; }));
    return imgCache.get(key);
  }

  return { mode, call, old, image, mockPassword: MOCK_PW };
})();
