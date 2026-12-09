/*
 * 데이터 저장소
 * 서버 모드: 메뉴·카드·문제·설정은 구글 Apps Script(드라이브), 문제 풀이 결과는 구글 시트에 저장 → 모든 기기가 같은 화면.
 * 미리보기 모드: 서버에 연결되지 않았을 때만, 이 브라우저(localStorage)에 저장.
 */
if (typeof structuredClone !== 'function') window.structuredClone = (o) => JSON.parse(JSON.stringify(o)); // 오래된 사파리용

const Store = (() => {
  const KEY = 'esr-data-v1';

  const ELNINO = { id: 'sim-elnino', section: 'sim', icon: '🌊', title: '엘니뇨 탐구실', unit: '대기와 해양', subjects: ['통합과학'],
    desc: '무역풍부터 표층·심층 해수, 용승, 수온, 기압, 강수량까지 평소와 엘니뇨 때의 변화를 단계별로 따라가고, 교과서 수온 그래프로 확인하고, 평소·엘니뇨·라니냐를 비교하고, 엘니뇨 때 우리나라 겨울이 어떻게 바뀌는지 알아봅니다.', url: 'sims/el-nino/' };

  const QNA_SEC = { id: 'qna', name: '질문방', icon: '💬', kind: 'qna' };

  const SAMPLE = {
    added: [ELNINO.id, 'sec-qna', 'rm-sample-materials'],
    config: {
      title: '재학쌤의 *독한 지구과학 공부방*',
      subtitle: '지구과학의 낭만을 같이 한번 누려봅시다.',
      // 맨 위 탭(메뉴). 이름·아이콘·순서를 관리자 화면에서 바꿀 수 있습니다.
      sections: [
        { id: 'sim', name: '시뮬레이션', icon: '🔭', kind: 'link' },
        { id: 'material', name: '수업자료', icon: '📂', kind: 'file' },
        { id: 'quiz', name: '문제방', icon: '✏️', kind: 'quiz' },
        QNA_SEC,
      ],
      units: ['고체 지구', '대기와 해양', '천체와 우주'],
      grades: ['1학년', '2학년', '3학년'],
      subjects: ['통합과학', '지구과학', '지구시스템과학', '행성우주과학'],
      adminPassword: '1234', // 미리보기 모드 전용. 실제 서버 연결 후에는 구글 시트에서 확인합니다.
    },
    items: [
      ELNINO,
      { id: 's1', section: 'sim', icon: '🌋', title: '판 경계 탐구실', unit: '고체 지구', subjects: ['통합과학', '지구과학'],
        desc: '발산·수렴·보존 경계에서 판이 움직이는 모습과 지형 변화를 관찰합니다.', url: '' },
      { id: 's2', section: 'sim', icon: '☁️', title: '단열 변화와 구름 생성', unit: '대기와 해양', subjects: ['지구시스템과학'],
        desc: '공기 덩어리를 들어 올리며 온도 변화와 상승 응결 고도를 탐구합니다.', url: '' },
      { id: 's3', section: 'sim', icon: '🪐', title: '케플러 법칙 관찰실', unit: '천체와 우주', subjects: ['행성우주과학'],
        desc: '이심률을 바꾸며 행성의 공전 속도와 면적 속도 일정 법칙을 확인합니다.', url: '' },
      { id: 'q1', section: 'quiz', icon: '🌍', title: '판 구조론 기본 문제', unit: '고체 지구', subjects: ['지구과학'],
        desc: '판 경계의 종류와 특징을 확인하는 기본 문제입니다.',
        questions: [
          { type: 'mc', text: '해령이 발달하는 판 경계의 종류는?', choices: ['발산형 경계', '수렴형 경계', '보존형 경계', '열점'], answer: 0,
            explain: '해령은 두 판이 서로 멀어지는 발산형 경계에서 맨틀 물질이 올라와 만들어집니다.' },
          { type: 'mc', text: '해양판이 섭입하는 수렴형 경계에서 화산은 주로 어디에 분포하는가?', choices: ['해구 바로 위', '섭입하는 판 쪽', '섭입당하는(위에 놓인) 판 쪽', '분포하지 않는다'], answer: 2,
            explain: '섭입하는 판이 일정 깊이에 도달해 마그마가 생성되므로, 화산은 섭입당하는(위에 놓인) 판 쪽에 분포합니다.' },
          { type: 'mc', text: '산안드레아스 단층은 어떤 경계의 예인가?', choices: ['발산형', '수렴형', '보존형', '해령'], answer: 2,
            explain: '두 판이 서로 어긋나게 미끄러지는 보존형(변환) 경계의 대표적인 예입니다.' },
          { type: 'mc', text: '판 경계에 대한 설명으로 옳은 것만을 <보기>에서 있는 대로 고른 것은?',
            bogi: 'ㄱ. 해령에서는 천발 지진이 주로 발생한다.\nㄴ. 해구에서는 새로운 해양 지각이 생성된다.\nㄷ. 변환 단층에서는 화산 활동이 활발하다.',
            choices: ['ㄱ', 'ㄴ', 'ㄱ, ㄷ', 'ㄴ, ㄷ', 'ㄱ, ㄴ, ㄷ'], answer: 0,
            explain: 'ㄱ. 해령(발산형 경계)에서는 천발 지진이 발생한다. (옳음)\nㄴ. 새로운 해양 지각은 해령에서 생성된다. (틀림)\nㄷ. 변환 단층(보존형 경계)에서는 화산 활동이 거의 없다. (틀림)' },
          { type: 'short', text: '대서양 중앙 해령처럼 판이 생성되는 곳에서 해양 지각의 나이는 해령에서 멀어질수록 어떻게 되는가? (한 단어)', answer: '많아진다',
            accept: ['많아진다', '증가', '늘어난다', '많아짐', '증가한다'],
            explain: '해령에서 새로 생성된 지각이 양쪽으로 이동하므로 해령에서 멀어질수록 나이가 많아집니다.' },
        ] },
    ],
    results: [],
  };

  // 예전에 저장된 데이터에 새 내장 카드·메뉴를 한 번만 넣거나 뺍니다(지운 뒤엔 다시 넣지 않음). 바뀌었으면 true.
  function migrate(d) {
    d.added = d.added || [];
    let changed = false;
    if (!d.added.includes(ELNINO.id)) {
      d.added.push(ELNINO.id); changed = true;
      if (!d.items.some(i => i.id === ELNINO.id)) d.items.unshift(structuredClone(ELNINO));
    }
    if (!d.added.includes('sec-qna')) {
      d.added.push('sec-qna'); changed = true;
      if (!d.config.sections.some(s => s.kind === 'qna')) d.config.sections.push(structuredClone(QNA_SEC));
    }
    // 예전 예시 카드(판 구조론 활동지, 대기 안정도 슬라이드)
    if (!d.added.includes('rm-sample-materials')) {
      d.added.push('rm-sample-materials'); changed = true;
      d.items = d.items.filter(i => i.id !== 'm1' && i.id !== 'm2');
    }
    if (!d.config.grades) { d.config.grades = ['1학년', '2학년', '3학년']; changed = true; }
    return changed;
  }

  /* ---------- 미리보기 모드: 이 브라우저(localStorage)에만 저장 ---------- */
  const loadLocal = () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        d.results = d.results || [];
        if (migrate(d)) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* 저장 실패는 무시 */ } }
        return d;
      }
    } catch (e) { /* 손상된 데이터는 예시로 되돌림 */ }
    return structuredClone(SAMPLE);
  };

  /* ---------- 서버 모드: 구글 Apps Script(질문방과 같은 서버)에 저장 → 모든 기기가 같은 화면 ----------
   * 열 때는 지난번에 받아 둔 내용(CACHE)을 먼저 보여 주고, 서버에서 새 내용이 오면 다시 그립니다.
   * 고치면 잠깐 모았다가(0.7초) 서버로 보냅니다. */
  const CACHE = 'esr-site-cache';
  const PWK = 'esr-qna-pw'; // 서버 관리자 비밀번호 (질문방·학습지와 같음)
  const canServer = typeof QnaAPI !== 'undefined' && QnaAPI.mode !== 'off';
  let mode = 'preview', db = null, rev = 0, serverEmpty = false;
  let hooks = {};
  let serverMats = [];

  const siteOf = (d) => { const config = { ...d.config }; delete config.adminPassword; return { config, items: d.items, added: d.added }; };
  const fromSite = (data) => {
    const d = structuredClone(data);
    d.config = { ...structuredClone(SAMPLE.config), ...d.config };
    d.items = d.items || []; d.results = [];
    migrate(d);
    return d;
  };
  const writeCache = (r) => { try { localStorage.setItem(CACHE, JSON.stringify(r)); } catch (e) { /* 공간 부족은 무시 */ } };
  const apply = (r) => {
    mode = 'server'; rev = Number(r.rev) || 0; serverEmpty = !r.data;
    db = r.data ? fromSite(r.data) : loadLocal(); // 서버가 비어 있으면 일단 이 브라우저 내용(처음엔 예시)
  };

  let timer = null, pushing = false, again = false, dirty = false;
  const state = (s, msg) => hooks.onSaveState && hooks.onSaveState(s, msg);
  async function push() {
    if (pushing) { again = true; return; }
    const pw = sessionStorage.getItem(PWK);
    if (!pw) return state('error', '관리자 로그인이 풀렸어요. 다시 로그인한 뒤 고쳐 주세요.');
    pushing = true;
    try {
      const data = siteOf(db);
      const r = await QnaAPI.call('adminSiteSave', { pw, data, baseRev: rev });
      rev = r.rev; serverEmpty = false;
      writeCache({ rev, data });
      if (!again) { dirty = false; state('saved'); }
    } catch (e) {
      state('error', e.message === 'CONFLICT' ? '다른 기기에서 먼저 고쳐졌어요. 새로고침(F5)한 뒤 다시 고쳐 주세요.'
        : e.auth ? '관리자 비밀번호가 맞지 않아요. 다시 로그인해 주세요.' : '서버에 저장하지 못했어요. (' + (e.message || '연결 오류') + ')');
    } finally {
      pushing = false;
      if (again) { again = false; push(); }
    }
  }
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // 저장: 미리보기는 localStorage, 서버 모드는 서버로
  const save = () => {
    if (mode !== 'server') {
      try { localStorage.setItem(KEY, JSON.stringify(db)); }
      catch (e) { db = loadLocal(); throw new Error('STORAGE_FULL'); }
      return;
    }
    dirty = true; state('saving');
    clearTimeout(timer); timer = setTimeout(push, 700);
  };
  const uid = () => Math.random().toString(36).slice(2, 9);

  return {
    get mode() { return mode; },
    // 처음 한 번: 서버에서 사이트 내용 받기. onRemote = 서버의 새 내용이 왔을 때, onSaveState = 저장 상태
    async init(h = {}) {
      hooks = h;
      if (!canServer) { db = loadLocal(); return; }
      let cached = null;
      try { cached = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch (e) { cached = null; }
      const fetching = QnaAPI.call('site');
      if (cached && cached.data) {
        apply(cached);
        fetching.then((r) => {
          writeCache(r);
          if (dirty || (Number(r.rev) === rev && !!r.data)) return; // 그대로거나, 고치는 중이면 덮어쓰지 않음
          apply(r); hooks.onRemote && hooks.onRemote();
        }).catch(() => { /* 서버에 못 닿으면 받아 둔 내용으로 */ });
        return;
      }
      try { const r = await fetching; writeCache(r); apply(r); }
      catch (e) { mode = 'preview'; db = loadLocal(); } // 서버가 아직 이 기능을 모르면(새 버전 배포 전) 예전처럼
    },
    async getConfig() { return structuredClone(db.config); },
    async saveConfig(cfg) { db.config = { ...db.config, ...cfg }; save(); },
    // 학습지는 「수업자료」 맨 앞에 붙입니다. 학생 기기에서도 똑같이 보입니다.
    //  - 관리자 화면에서 끌어다 놓아 올린 것: 구글 드라이브(서버)에 저장 → setServerMaterials()로 받아 둠
    //  - 저장소 파일(materials/list.js + materials/pdf/)에 넣은 것
    setServerMaterials(list) { serverMats = Array.isArray(list) ? list : []; },
    async getItems() {
      const card = (m, url) => ({ id: 'ws-' + m.id, section: 'material', icon: m.icon || '📄', title: m.title, unit: m.unit || '',
        subjects: m.subjects || [], desc: m.desc || '', url, fileType: 'PDF', fixed: true });
      const fromServer = serverMats.map(m => card(m, 'materials/view.html?sid=' + encodeURIComponent(m.id)));
      const fromRepo = (window.MATERIALS || []).map(m => card(m, 'materials/view.html?id=' + encodeURIComponent(m.id)));
      return [...fromServer, ...fromRepo, ...structuredClone(db.items)];
    },
    async getItem(id) { return structuredClone(db.items.find(i => i.id === id) || null); },
    async saveItem(item) {
      if (!item.id) { item.id = uid(); db.items.push(item); }
      else {
        const i = db.items.findIndex(x => x.id === item.id);
        if (i >= 0) db.items[i] = item; else db.items.push(item);
      }
      save(); return item;
    },
    async deleteItem(id) { db.items = db.items.filter(i => i.id !== id); save(); },
    async moveItem(id, dir) {
      const it = db.items.find(i => i.id === id);
      const same = db.items.filter(i => i.section === it.section);
      const pos = same.indexOf(it), swap = same[pos + dir];
      if (!swap) return;
      const a = db.items.indexOf(it), b = db.items.indexOf(swap);
      [db.items[a], db.items[b]] = [db.items[b], db.items[a]];
      save();
    },
    async submitResult(r) {
      if (mode === 'server') return QnaAPI.call('quizSubmit', { result: r });
      db.results.push({ ...r, time: new Date().toISOString() }); save();
    },
    async getResults() {
      if (mode === 'server') return QnaAPI.call('adminResults', { pw: sessionStorage.getItem(PWK) });
      return structuredClone(db.results);
    },
    async clearResults() { db.results = []; save(); },
    // 서버 모드: Apps Script에 적은 비밀번호로 확인. 서버가 비어 있으면 지금 보이는 내용으로 서버를 시작합니다.
    async checkAdmin(pw) {
      if (mode !== 'server') return pw === db.config.adminPassword;
      try { await QnaAPI.call('adminCheck', { pw }); }
      catch (e) { if (e.auth) return false; throw e; }
      sessionStorage.setItem(PWK, pw);
      if (serverEmpty) { dirty = true; await push(); }
      return true;
    },
    async resetAll() { db = structuredClone(SAMPLE); save(); },
  };
})();
