/**
 * 재학쌤의 독한 지구과학 공부방 · 질문방 서버 (구글 Apps Script)
 *
 * 이 코드는 구글 시트의 [확장 프로그램 → Apps Script]에 붙여 넣어 씁니다.
 * - 질문·답변은 이 시트의 'boards'(게시판), 'questions'(질문) 탭에 저장돼요.
 * - 사진은 선생님 구글 드라이브의 '질문방 사진' 폴더에 저장돼요. (공유하지 않음, 사이트가 대신 보여 줌)
 * - 학생 학번·이름은 선생님(관리자)에게만 보여요.
 *
 * ⚠️ 아래 ADMIN_PASSWORD를 선생님만 아는 비밀번호로 바꾼 뒤 배포하세요.
 *    (이 비밀번호는 이 구글 프로젝트 안에만 있고, 공개된 사이트 코드에는 들어가지 않아요.)
 */
const ADMIN_PASSWORD = '여기에-관리자-비밀번호를-적으세요';

const LIMITS = { title: 80, body: 3000, answer: 5000, images: 3, imageChars: 3500000, sid: 20, name: 20 };
const BOARD_COLS = ['id', 'title', 'grade', 'order', 'createdAt'];
const Q_COLS = ['id', 'boardId', 'createdAt', 'sid', 'name', 'title', 'body', 'images', 'code',
                'answer', 'answerImages', 'answeredAt', 'public'];
// 수업자료 학습지 (PDF는 드라이브 '수업자료 학습지' 폴더, 목록은 'materials' 탭)
const MAT_COLS = ['id', 'title', 'unit', 'subjects', 'desc', 'icon', 'fileId', 'size', 'order', 'createdAt'];
const MAT_MAX_CHARS = 28000000; // PDF 약 20MB (base64 글자 수)
// 사이트 내용(메뉴·카드·문제·설정)은 드라이브 '공부방 사이트 데이터' 폴더의 site-data.json 한 파일에 저장해요.
// 고칠 때마다 바로 전 내용을 site-data-backup.json 에 남겨 둬요.
const SITE_MAX_CHARS = 30000000;
// 문제 풀이 결과는 이 시트의 'results' 탭에 쌓여요.
const R_COLS = ['time', 'quizId', 'quizTitle', 'sid', 'name', 'score', 'total', 'answers'];

/* ---------- 들어오는 요청 ---------- */
function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: '요청을 읽을 수 없어요' }); }
  try {
    const fn = ACTIONS[req.action];
    if (!fn) return out({ ok: false, error: '알 수 없는 요청이에요' });
    if (req.action.indexOf('admin') === 0 && !isAdmin(req.pw)) return out({ ok: false, error: '관리자 비밀번호가 맞지 않아요', auth: false });
    return out({ ok: true, data: fn(req) });
  } catch (err) {
    return out({ ok: false, error: String(err && err.message || err) });
  }
}
function doGet() { return out({ ok: true, data: '질문방 서버가 켜져 있어요' }); }
const out = (obj) => ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
const isAdmin = (pw) => typeof pw === 'string' && pw.length > 0 && pw === ADMIN_PASSWORD && ADMIN_PASSWORD.indexOf('여기에') !== 0;

/* ---------- 시트 도구 ---------- */
function sheet(name, cols) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@'); // 모든 칸을 글자로 (번호·날짜 자동 변환 막기)
    sh.appendRow(cols); sh.setFrozenRows(1);
  }
  return sh;
}
function rows(name, cols) {
  const sh = sheet(name, cols), v = sh.getDataRange().getValues();
  const head = v[0];
  return v.slice(1).map((r, i) => { const o = { _row: i + 2 }; head.forEach((h, k) => (o[h] = r[k])); return o; });
}
function writeRow(name, cols, obj) {
  const sh = sheet(name, cols);
  const line = cols.map(c => (obj[c] === undefined ? '' : obj[c]));
  if (obj._row) sh.getRange(obj._row, 1, 1, cols.length).setValues([line]);
  else sh.appendRow(line);
}
const uid = () => Utilities.getUuid().replace(/-/g, '').slice(0, 10);
const now = () => String(Date.now());           // 시각은 숫자(밀리초)로 저장
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const isPublic = (q) => q.public === true || String(q.public).toUpperCase() === 'TRUE';
const ids = (v) => String(v || '').split(',').filter(Boolean);
function withLock(fn) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ---------- 사진 (드라이브) ---------- */
function folder() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* 지워졌으면 새로 만듦 */ } }
  const f = DriveApp.createFolder('질문방 사진');
  props.setProperty('FOLDER_ID', f.getId());
  return f;
}
function saveImages(list, prefix) {
  if (!Array.isArray(list)) return [];
  if (list.length > LIMITS.images) throw new Error(`사진은 ${LIMITS.images}장까지 올릴 수 있어요`);
  const f = folder();
  return list.map((d, i) => {
    const m = /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(String(d));
    if (!m) throw new Error('사진 형식이 올바르지 않아요');
    if (m[3].length > LIMITS.imageChars) throw new Error('사진이 너무 커요');
    const blob = Utilities.newBlob(Utilities.base64Decode(m[3]), m[1], `${prefix}-${i + 1}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`);
    return f.createFile(blob).getId();
  });
}
function readImage(id) {
  const b = DriveApp.getFileById(id).getBlob();
  return `data:${b.getContentType()};base64,${Utilities.base64Encode(b.getBytes())}`;
}
function matFolder() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('MAT_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* 지워졌으면 새로 만듦 */ } }
  const f = DriveApp.createFolder('수업자료 학습지');
  props.setProperty('MAT_FOLDER_ID', f.getId());
  return f;
}
const matList = () => rows('materials', MAT_COLS).sort((a, b) => Number(a.order) - Number(b.order));
const matView = (m) => ({ id: m.id, title: m.title, unit: m.unit, subjects: ids(m.subjects), desc: m.desc, icon: m.icon,
  size: Number(m.size) || 0, createdAt: Number(m.createdAt) || 0 });
function matFields(obj, src) {
  obj.title = str(src.title, 80) || '학습지';
  obj.unit = str(src.unit, 30);
  obj.subjects = (Array.isArray(src.subjects) ? src.subjects : []).map(s => str(s, 30).replace(/,/g, ' ')).filter(Boolean).join(',');
  obj.desc = str(src.desc, 300);
  obj.icon = str(src.icon, 8);
}
/* ---------- 사이트 내용 (드라이브 JSON 파일) ---------- */
function siteFolder() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SITE_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* 지워졌으면 새로 만듦 */ } }
  const f = DriveApp.createFolder('공부방 사이트 데이터');
  props.setProperty('SITE_FOLDER_ID', f.getId());
  return f;
}
function siteFile(name) {
  const it = siteFolder().getFilesByName(name);
  return it.hasNext() ? it.next() : null;
}
const siteRev = () => Number(PropertiesService.getScriptProperties().getProperty('SITE_REV') || 0);
function trashImages(list) { list.forEach(id => { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* 이미 없음 */ } }); }

/* ---------- 학생에게 보내는 모양 (학번·이름 없음) ---------- */
function publicView(q) {
  return { id: q.id, boardId: q.boardId, createdAt: Number(q.createdAt), title: q.title, body: q.body,
    images: ids(q.images).length, answer: q.answer, answerImages: ids(q.answerImages).length,
    answeredAt: Number(q.answeredAt) || 0, public: isPublic(q) };
}
function adminView(q) { return Object.assign(publicView(q), { sid: String(q.sid), name: String(q.name), code: String(q.code) }); }

/* ---------- 요청 처리 ---------- */
const ACTIONS = {
  // 게시판 목록 (공개된 질문 수 포함)
  boards() {
    const qs = rows('questions', Q_COLS);
    return rows('boards', BOARD_COLS)
      .sort((a, b) => Number(a.order) - Number(b.order))
      .map(b => ({ id: b.id, title: b.title, grade: b.grade, order: b.order,
        publicCount: qs.filter(q => q.boardId === b.id && isPublic(q)).length }));
  },

  // 게시판의 공개된 질문
  publicList(req) {
    return rows('questions', Q_COLS).filter(q => q.boardId === req.boardId && isPublic(q))
      .sort((a, b) => Number(b.answeredAt || b.createdAt) - Number(a.answeredAt || a.createdAt)).map(publicView);
  },

  // 질문 보내기 → 확인 번호
  ask(req) {
    const board = rows('boards', BOARD_COLS).find(b => b.id === req.boardId);
    if (!board) throw new Error('게시판을 찾을 수 없어요');
    const sid = str(req.sid, LIMITS.sid), name = str(req.name, LIMITS.name), title = str(req.title, LIMITS.title), body = str(req.body, LIMITS.body);
    if (!sid || !name) throw new Error('학번과 이름을 적어 주세요');
    if (!title && !body && !(req.images || []).length) throw new Error('질문 내용을 적어 주세요');
    return withLock(() => {
      const all = rows('questions', Q_COLS);
      const recent = all.filter(q => String(q.sid) === sid && Date.now() - Number(q.createdAt) < 60 * 1000);
      if (recent.length >= 3) throw new Error('잠시 후에 다시 보내 주세요');
      const codes = new Set(all.map(q => q.code));
      let code; do { code = makeCode(); } while (codes.has(code));
      const id = uid();
      const images = saveImages(req.images, `질문-${id}`);
      writeRow('questions', Q_COLS, { id, boardId: board.id, createdAt: now(), sid, name, title, body,
        images: images.join(','), code, answer: '', answerImages: '', answeredAt: '', public: 'FALSE' });
      return { id, code };
    });
  },

  // 확인 번호로 내 질문 보기 (공개 여부와 상관없이 본인 것은 보임)
  mine(req) {
    const codes = (req.codes || []).map(c => String(c).toUpperCase().trim()).filter(Boolean).slice(0, 50);
    const boards = rows('boards', BOARD_COLS);
    return rows('questions', Q_COLS).filter(q => codes.indexOf(String(q.code)) >= 0).map(q => {
      const b = boards.find(x => x.id === q.boardId);
      return Object.assign(publicView(q), { code: q.code, boardTitle: b ? b.title : '' });
    });
  },

  // 사진 한 장: 공개된 질문, 확인 번호가 맞는 질문, 관리자만
  image(req) {
    const q = rows('questions', Q_COLS).find(x => x.id === req.qid);
    if (!q) throw new Error('질문을 찾을 수 없어요');
    const ok = isPublic(q) || (req.code && String(req.code).toUpperCase() === String(q.code)) || isAdmin(req.pw);
    if (!ok) throw new Error('볼 수 없는 사진이에요');
    const list = ids(req.kind === 'a' ? q.answerImages : q.images);
    const id = list[Number(req.idx) || 0];
    if (!id) throw new Error('사진이 없어요');
    return readImage(id);
  },

  /* ----- 사이트 내용 (모든 학생이 같은 화면을 보도록) ----- */
  site() {
    const f = siteFile('site-data.json');
    return { rev: siteRev(), data: f ? JSON.parse(f.getBlob().getDataAsString('UTF-8')) : null };
  },
  // 문제 풀이 결과 보내기
  quizSubmit(req) {
    const r = req.result || {};
    const sid = str(r.sid, LIMITS.sid), name = str(r.name, LIMITS.name);
    if (!sid || !name) throw new Error('학번과 이름이 없어요');
    return withLock(() => {
      writeRow('results', R_COLS, { time: now(), quizId: str(r.quizId, 40), quizTitle: str(r.quizTitle, 100), sid, name,
        score: String(Number(r.score) || 0), total: String(Number(r.total) || 0),
        answers: (Array.isArray(r.answers) ? r.answers : []).map(a => str(a, 300)).join(' | ').slice(0, 5000) });
      return true;
    });
  },

  /* ----- 수업자료 학습지 ----- */
  materials() { return matList().map(matView); },
  materialFile(req) {
    const m = matList().find(x => x.id === req.id);
    if (!m) throw new Error('학습지를 찾을 수 없어요');
    const b = DriveApp.getFileById(m.fileId).getBlob();
    return Object.assign(matView(m), { data: Utilities.base64Encode(b.getBytes()) });
  },

  /* ----- 관리자 ----- */
  adminCheck() { return true; },

  // 사이트 내용 저장: baseRev가 지금 버전과 다르면 다른 기기에서 먼저 고친 것이라 막아요.
  adminSiteSave(req) {
    const d = req.data;
    if (!d || typeof d !== 'object' || !d.config || !Array.isArray(d.items)) throw new Error('사이트 내용 형식이 올바르지 않아요');
    const text = JSON.stringify({ config: d.config, items: d.items, added: Array.isArray(d.added) ? d.added : [] });
    if (text.length > SITE_MAX_CHARS) throw new Error('사이트 내용이 너무 커요 (문제 그림을 줄여 주세요)');
    return withLock(() => {
      const rev = siteRev();
      if (Number(req.baseRev) !== rev) throw new Error('CONFLICT');
      const cur = siteFile('site-data.json');
      if (cur) {
        const old = cur.getBlob().getDataAsString('UTF-8');
        const bak = siteFile('site-data-backup.json');
        if (bak) bak.setContent(old); else siteFolder().createFile('site-data-backup.json', old, 'application/json');
        cur.setContent(text);
      } else siteFolder().createFile('site-data.json', text, 'application/json');
      PropertiesService.getScriptProperties().setProperty('SITE_REV', String(rev + 1));
      return { rev: rev + 1 };
    });
  },
  adminResults() {
    return rows('results', R_COLS).map(r => ({ time: Number(r.time), quizId: String(r.quizId), quizTitle: String(r.quizTitle),
      sid: String(r.sid), name: String(r.name), score: Number(r.score), total: Number(r.total),
      answers: String(r.answers || '').split(' | ').filter(s => s !== '') }));
  },

  // 학습지 올리기: data = PDF 파일 내용(base64). 새 학습지는 맨 앞에 붙어요.
  adminMaterialAdd(req) {
    const data = String(req.data || '');
    if (!data) throw new Error('파일이 비어 있어요');
    if (data.length > MAT_MAX_CHARS) throw new Error('파일이 너무 커요 (20MB까지)');
    const bytes = Utilities.base64Decode(data);
    if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== '%PDF') throw new Error('PDF 파일만 올릴 수 있어요');
    return withLock(() => {
      const list = matList();
      const obj = { id: uid(), createdAt: now(), size: String(bytes.length),
        order: String(list.length ? Math.min.apply(null, list.map(x => Number(x.order) || 0)) - 1 : 0) };
      matFields(obj, req.material || {});
      obj.fileId = matFolder().createFile(Utilities.newBlob(bytes, 'application/pdf', obj.title + '.pdf')).getId();
      writeRow('materials', MAT_COLS, obj);
      return matView(obj);
    });
  },
  adminMaterialSave(req) {
    return withLock(() => {
      const src = req.material || {};
      const m = matList().find(x => x.id === src.id);
      if (!m) throw new Error('학습지를 찾을 수 없어요');
      matFields(m, src);
      writeRow('materials', MAT_COLS, m);
      try { DriveApp.getFileById(m.fileId).setName(m.title + '.pdf'); } catch (e) { /* 이름 바꾸기 실패는 무시 */ }
      return matView(m);
    });
  },
  adminMaterialMove(req) {
    return withLock(() => {
      const list = matList();
      const i = list.findIndex(x => x.id === req.id), j = i + (req.dir < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= list.length) return false;
      [list[i], list[j]] = [list[j], list[i]];
      list.forEach((x, k) => { x.order = String(k + 1); writeRow('materials', MAT_COLS, x); });
      return true;
    });
  },
  adminMaterialDelete(req) {
    return withLock(() => {
      const m = matList().find(x => x.id === req.id);
      if (!m) return true;
      trashImages([m.fileId]); // 드라이브 휴지통으로 (30일 동안 되살릴 수 있어요)
      sheet('materials', MAT_COLS).deleteRow(m._row);
      return true;
    });
  },

  adminBoardSave(req) {
    return withLock(() => {
      const list = rows('boards', BOARD_COLS);
      const b = req.board || {};
      const old = list.find(x => x.id === b.id);
      const obj = old || { id: uid(), createdAt: now(), order: list.length ? Math.max.apply(null, list.map(x => Number(x.order) || 0)) + 1 : 1 };
      obj.title = str(b.title, 60) || '새 게시판';
      obj.grade = str(b.grade, 10);
      writeRow('boards', BOARD_COLS, obj);
      return obj.id;
    });
  },
  adminBoardMove(req) {
    return withLock(() => {
      const list = rows('boards', BOARD_COLS).sort((a, b) => Number(a.order) - Number(b.order));
      const i = list.findIndex(x => x.id === req.id), j = i + (req.dir < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= list.length) return false;
      [list[i], list[j]] = [list[j], list[i]];
      list.forEach((x, k) => { x.order = k + 1; writeRow('boards', BOARD_COLS, x); });
      return true;
    });
  },
  adminBoardDelete(req) {
    return withLock(() => {
      const qs = rows('questions', Q_COLS).filter(q => q.boardId === req.id);
      if (qs.length) throw new Error(`이 게시판에 질문이 ${qs.length}개 있어요. 질문을 먼저 지워 주세요.`);
      const b = rows('boards', BOARD_COLS).find(x => x.id === req.id);
      if (b) sheet('boards', BOARD_COLS).deleteRow(b._row);
      return true;
    });
  },

  // 질문 목록 (학번·이름 포함)
  adminList(req) {
    return rows('questions', Q_COLS).filter(q => !req.boardId || q.boardId === req.boardId)
      .sort((a, b) => Number(b.createdAt) - Number(a.createdAt)).map(adminView);
  },

  // 답변 저장: keep = 남길 기존 답변 사진 번호, images = 새 사진
  adminAnswer(req) {
    return withLock(() => {
      const q = rows('questions', Q_COLS).find(x => x.id === req.qid);
      if (!q) throw new Error('질문을 찾을 수 없어요');
      const old = ids(q.answerImages), keep = (req.keep || []).map(Number);
      const kept = old.filter((_, i) => keep.indexOf(i) >= 0);
      if (kept.length + (req.images || []).length > LIMITS.images) throw new Error(`답변 사진은 ${LIMITS.images}장까지예요`);
      trashImages(old.filter((_, i) => keep.indexOf(i) < 0));
      const added = saveImages(req.images || [], `답변-${q.id}`);
      q.answer = str(req.answer, LIMITS.answer);
      q.answerImages = kept.concat(added).join(',');
      q.answeredAt = q.answer || q.answerImages ? now() : '';
      if (!q.answer && !q.answerImages) q.public = 'FALSE';
      writeRow('questions', Q_COLS, q);
      return adminView(q);
    });
  },
  adminPublic(req) {
    return withLock(() => {
      const q = rows('questions', Q_COLS).find(x => x.id === req.qid);
      if (!q) throw new Error('질문을 찾을 수 없어요');
      if (req.public && !q.answer && !q.answerImages) throw new Error('답변을 먼저 저장해 주세요');
      q.public = req.public ? 'TRUE' : 'FALSE';
      writeRow('questions', Q_COLS, q);
      return adminView(q);
    });
  },
  adminDelete(req) {
    return withLock(() => {
      const q = rows('questions', Q_COLS).find(x => x.id === req.qid);
      if (!q) return true;
      trashImages(ids(q.images).concat(ids(q.answerImages)));
      sheet('questions', Q_COLS).deleteRow(q._row);
      return true;
    });
  },
};

function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = ''; for (let i = 0; i < 6; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}

/** 처음 한 번 실행: 시트 탭과 사진 폴더를 만들고 권한을 허락받아요. */
function setup() {
  sheet('boards', BOARD_COLS);
  sheet('questions', Q_COLS);
  sheet('materials', MAT_COLS);
  sheet('results', R_COLS);
  folder();
  matFolder();
  siteFolder();
  Logger.log('준비 완료! 이제 [배포 → 새 배포]를 눌러 웹 앱으로 배포하세요.');
}
