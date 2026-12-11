// 티켓링크 티켓오픈 공지 수집기 (공지 목록 JSON 최대 3페이지, 공지 상세·상품 페이지는 열지 않음)
// 사용: node ticketlink.js [--dry-run] [--limit N] [--pages N] [--cache DIR] [--ids 1,2,3]
//   --dry-run : DB에 쓰지 않고 파싱 결과·합치기 판정만 출력. 합치기 판정에는 읽기 전용으로 DB가 필요하다:
//               SUPABASE_URL + SUPABASE_ANON_KEY(publishable 키, 공개 테이블만 읽음) 또는 SUPABASE_SERVICE_KEY.
//   --cache   : DIR의 ticketlink-notice-p{N}.json 을 먼저 쓴다 (표본 재요청 방지). 캐시에 없는 페이지는 dry-run이면 건너뛴다.
//   --ids     : 이 공지 id만 처리 (표본 확인용)
// 범위: noticeCategoryCode=TICKET_OPEN, sortCode=OPEN_DATE, subCategoryId=14(콘서트·팬미팅)만.
//       국내 웹 비노출(webExposureYn≠Y)·글로벌 전용 공지는 제외. 새 공지만 처리(vendor_notices 대조).
// 환경변수(DB 모드): SUPABASE_URL, SUPABASE_SERVICE_KEY (GitHub Actions secrets에만 둔다)
import fs from "node:fs";
import path from "node:path";

const VENDOR = "ticketlink";
const SITE = "https://www.ticketlink.co.kr";
const LIST_URL = SITE + "/help/notice";
const API_URL = (page) => `${SITE}/help/getNoticeList?page=${page}&noticeCategoryCode=TICKET_OPEN&title=&sortCode=OPEN_DATE`;
const NOTICE_URL = (id) => `${SITE}/help/notice/${id}`;
const PRODUCT_URL = (id) => `${SITE}/product/${id}`;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
const DELAY_MS = 2000;
const KST = "+09:00";
const MAX_PAGES = 3;
const CONCERT_SUB_CATEGORY = 14; // 티켓링크 subCategoryId: 14=콘서트·팬미팅, 15=연극, 16=뮤지컬, 18=클래식, 85=가족뮤지컬

// ---------- args ----------
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const DRY = flag("--dry-run");
const LIMIT = Number(opt("--limit", DRY ? 3 : 100));
const PAGES = Math.min(MAX_PAGES, Number(opt("--pages", MAX_PAGES)));
const CACHE = opt("--cache", null);
const ONLY = opt("--ids", "").split(",").map((s) => s.trim()).filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.error("[ticketlink]", ...a);

// ---------- fetch ----------
let lastFetch = 0;
async function fetchListPage(page) {
  const cacheName = `ticketlink-notice-p${page}.json`;
  if (CACHE) {
    const p = path.join(CACHE, cacheName);
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf8"));
    if (DRY) { log(`캐시에 ${cacheName} 없음 → dry-run이라 요청하지 않음`); return null; }
  }
  const wait = lastFetch + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastFetch = Date.now();
  const res = await fetch(API_URL(page), { headers: { "user-agent": UA, accept: "application/json", "accept-language": "ko-KR,ko;q=0.9", referer: LIST_URL, "x-requested-with": "XMLHttpRequest" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} getNoticeList page=${page}`);
  const json = await res.json();
  if (CACHE) fs.writeFileSync(path.join(CACHE, cacheName), JSON.stringify(json));
  return json;
}

// ---------- 본문 파싱 ----------
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n) => String(n).padStart(2, "0");
const weekdayOf = (date) => new Date(date + "T00:00:00Z").getUTCDay();
function addDays(date, n) { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

function htmlToText(html) {
  return (html || "")
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/​/g, "")
    .split("\n").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}

// "2027년 02월 20일" / "2027.02.20" / "02월 21일"(연도 없음) → 날짜 목록(순서대로). 연도 없는 것은 앞 날짜의 연도를 쓴다
function findDates(s) {
  const out = [];
  const re = /(?:(\d{4})\s*[년.]\s*)?(\d{1,2})\s*[월.]\s*(\d{1,2})\s*일?/g;
  let m, year = null;
  while ((m = re.exec(s))) {
    if (m[1]) year = +m[1];
    if (!year) continue;
    const mo = +m[2], da = +m[3];
    if (mo < 1 || mo > 12 || da < 1 || da > 31) continue;
    out.push(`${year}-${pad(mo)}-${pad(da)}`);
  }
  return out;
}

// "17시" / "오후 5시" / "17:00" / "19시 30분" → "HH:MM" 목록
function findTimes(s) {
  const out = [];
  const re = /(오전|오후|낮|저녁|밤)?\s*(\d{1,2})\s*(?::\s*(\d{2})|시(?:\s*(\d{1,2})\s*분)?)/g;
  let m;
  while ((m = re.exec(s))) {
    let hh = +m[2]; const mm = +(m[3] ?? m[4] ?? 0);
    if (hh > 24 || mm > 59) continue;
    if ((m[1] === "오후" || m[1] === "저녁" || m[1] === "밤") && hh < 12) hh += 12;
    if (m[1] === "오전" && hh === 12) hh = 0;
    out.push(`${pad(hh)}:${pad(mm)}`);
  }
  return out;
}

// "토 17시 / 일 15시", "금 20시 / 토,일 18시", "평일 19시 30분 / 주말 15시, 19시", "오후 7시" → {byWeekday: {wd:[times]}, all:[times]}
function parseTimeLine(line) {
  const byWeekday = {}; let all = [];
  for (const seg of line.split(/\s*[\/|]\s*/)) {
    const times = findTimes(seg.replace(/\d{4}\s*년/g, ""));
    if (!times.length) continue;
    const head = seg.split(/\d/)[0]; // 시각 앞부분에서 요일만
    const wds = new Set();
    if (/평일/.test(head)) [1, 2, 3, 4, 5].forEach((w) => wds.add(w));
    if (/주말/.test(head)) [0, 6].forEach((w) => wds.add(w));
    for (const ch of head.replace(/요일/g, "")) { const i = WD.indexOf(ch); if (i >= 0) wds.add(i); }
    if (!wds.size) all = all.concat(times);
    else for (const w of wds) byWeekday[w] = (byWeekday[w] || []).concat(times);
  }
  return { byWeekday, all };
}

// 본문 → 회차 목록. 공연 기간(또는 공연 일시) + 공연 시간 문장으로 만든다. 해석 안 되면 날짜만 + 사유
function parseShowDates(text, warnings) {
  const lines = text.split("\n");
  const periodLine = lines.find((l) => /^공연\s*(기간|일시|일자|날짜)\s*[:：]/.test(l)) || lines.find((l) => /공연\s*(기간|일시|일자)/.test(l));
  const timeLine = lines.find((l) => /^공연\s*시간\s*[:：]/.test(l)) || lines.find((l) => /공연\s*시간\s*[:：]/.test(l));
  if (!periodLine) { warnings.push("본문에 공연 기간 없음"); return []; }
  const body = periodLine.replace(/^.*?[:：]\s*/, "");
  const dates = findDates(body);
  if (!dates.length) { warnings.push(`공연 기간 해석 실패: "${body}"`); return []; }
  let days;
  if (dates.length >= 2 && /[~∼〜-]/.test(body)) {
    const [a, b] = [dates[0], dates[dates.length - 1]].sort();
    days = []; for (let d = a; d <= b; d = addDays(d, 1)) { days.push(d); if (days.length > 31) break; }
    if (days.length > 31) { warnings.push(`공연 기간 31일 초과 (${a}~${b}) → 앞 31일만`); days = days.slice(0, 31); }
  } else days = [...new Set(dates)];

  // 공연 일시 한 줄에 시각이 같이 있는 경우("2027년 1월 10일(토) 오후 6시")
  const inlineTimes = findTimes(body.replace(/\d{4}\s*[년.]\s*\d{1,2}\s*[월.]\s*\d{1,2}\s*일?|\(\s*[월화수목금토일]\s*\)/g, ""));
  const tl = timeLine ? parseTimeLine(timeLine.replace(/^.*?[:：]\s*/, "")) : { byWeekday: {}, all: inlineTimes };
  if (!timeLine && !inlineTimes.length) warnings.push("본문에 공연 시간 없음 → 시각 미정");

  const out = [];
  for (const date of days) {
    const wd = weekdayOf(date);
    const times = tl.byWeekday[wd] || (Object.keys(tl.byWeekday).length && tl.all.length === 0 ? [] : tl.all);
    if (!times.length) {
      if (timeLine) warnings.push(`${date}(${WD[wd]}) 시각 해석 실패: "${timeLine}"`);
      out.push({ date, starts_at: `${date}T00:00:00${KST}`, date_only: true });
    } else for (const t of [...new Set(times)]) out.push({ date, starts_at: `${date}T${t}:00${KST}`, date_only: false });
  }
  return out;
}

// ---------- 공지 1건 → 레코드 ----------
const clean = (s) => (s || "").replace(/<[^>]+>/g, "").replace(/​/g, "").replace(/\s+/g, " ").trim();
function cleanTitle(raw) {
  let t = clean(raw);
  const badge = (t.match(/^\[([^\]]+)\]/) || [])[1] || null;
  t = t.replace(/^\[[^\]]+\]\s*/, "").replace(/\s*(티켓\s*오픈\s*안내|티켓\s*오픈|예매\s*안내)\s*$/i, "").trim();
  return { title: t, badge };
}

function buildRecords(n) {
  const warnings = [];
  const { title, badge } = cleanTitle(n.title);
  const text = htmlToText(n.content);
  const genre = /팬미팅|팬 미팅|FANMEETING|FAN MEETING|FAN PARTY|팬파티|팬 파티|팬콘|FANCON/i.test(title + " " + text.slice(0, 200)) ? "fanmeeting" : "concert";
  const venue = clean(n.placeName) || (text.match(/공연\s*장소\s*[:：]\s*(.+)/) || [])[1]?.trim() || null;
  if (!venue) warnings.push("공연장 없음");
  const show = { title, venue, genre };
  const productId = n.productId ? String(n.productId) : null;
  if (!productId) warnings.push("상품 id 없음 → 상품 URL 대신 공지 URL");
  const link = { vendor_id: VENDOR, vendor_product_id: productId, product_url: productId ? PRODUCT_URL(productId) : NOTICE_URL(n.noticeId), notice_url: NOTICE_URL(n.noticeId) };

  const schedules = [];
  const openAt = n.ticketOpenDatetime ? n.ticketOpenDatetime.replace(/Z$|[+-]\d{2}:\d{2}$/, "") + KST : null;
  if (openAt) schedules.push({ kind: "general", starts_at: openAt, label: null, source: "collected" }); // 티켓링크는 선예매 구분 없음 → 일반예매
  else warnings.push("오픈 일시 없음");
  if (/선예매|팬클럽|멤버십|선 예매/.test(text)) warnings.push("본문에 선예매 언급 (목록에는 구분 없음)");

  const showDates = parseShowDates(text, warnings);
  if (!showDates.length) warnings.push("회차 없음");
  // 취소 마감: 규정 미확인 → 비워 둔다 (화면에서 "취소 마감 확인 필요")

  const notice = {
    vendor_id: VENDOR, vendor_notice_id: String(n.noticeId), title: clean(n.title), notice_url: NOTICE_URL(n.noticeId),
    badge, posted_at: n.registerDatetime ? (typeof n.registerDatetime === "number" ? kstDate(n.registerDatetime) : String(n.registerDatetime).slice(0, 10)) : null, open_at: openAt,
    parse_status: warnings.length ? "needs_review" : "ok", parse_error: warnings.join("; ") || null,
    raw: { ...n, content: undefined, contentEng: undefined, contentJa: undefined, contentZh: undefined, noticeList: undefined, body_text: text },
  };
  return { notice, show, link, show_dates: showDates.map(({ date, ...x }) => x), schedules, first_date: showDates[0]?.date || null, warnings };
}

// ---------- 같은 공연 합치기 ----------
const normVenue = (s) => (s || "").toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, "").replace(/[\s\-_·.,'’"“”]/g, "").replace(/(공연장|홀|극장|아트센터|아트홀)$/g, (m) => m);
const normTitle = (s) => (s || "").toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]|[〈〉<>《》「」『』‘’'"“”]/g, " ").replace(/[^0-9a-z가-힣]+/g, "");
function dice(a, b) {
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const grams = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
  const A = grams(a), B = grams(b); let hit = 0;
  for (const [g, c] of A) hit += Math.min(c, B.get(g) || 0);
  return (2 * hit) / (a.length - 1 + b.length - 1);
}
const kstDate = (iso) => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().slice(0, 10);

// 기존 공연(합쳐지지 않은 것) 목록: id, title, venue, 첫 공연일, 예매처
async function loadExistingShows(d) {
  const rows = await d.select("shows", "select=id,title,venue,show_dates(starts_at),show_links(vendor_id)&merged_into_id=is.null");
  return rows.map((s) => ({
    id: s.id, title: s.title, venue: s.venue, vendors: (s.show_links || []).map((l) => l.vendor_id),
    first_date: (s.show_dates || []).map((x) => kstDate(x.starts_at)).sort()[0] || null,
  }));
}

// 판정: merge(확실) / candidate(애매, 따로 넣고 표시) / new
function matchShow(rec, existing) {
  const v = normVenue(rec.show.venue), t = normTitle(rec.show.title);
  let best = null;
  for (const e of existing) {
    if (e.vendors.includes(VENDOR)) continue; // 이미 티켓링크 링크가 있는 공연은 product_url로 찾는다
    const ev = normVenue(e.venue);
    const venueMatch = !!(v && ev && (v === ev || v.includes(ev) || ev.includes(v)));
    const dateMatch = !!(rec.first_date && e.first_date && rec.first_date === e.first_date);
    const sim = dice(t, normTitle(e.title));
    let verdict = "new";
    if (venueMatch && dateMatch && sim >= 0.45) verdict = "merge";
    else if ((venueMatch && dateMatch) || (dateMatch && sim >= 0.6) || (venueMatch && sim >= 0.6)) verdict = "candidate";
    if (verdict === "new") continue;
    const score = (venueMatch ? 1 : 0) + (dateMatch ? 1 : 0) + sim;
    if (!best || score > best.score) best = { verdict, score, show: e, venueMatch, dateMatch, sim: +sim.toFixed(2) };
  }
  return best || { verdict: "new" };
}

// ---------- Supabase REST ----------
function db(readOnly) {
  const url = process.env.SUPABASE_URL;
  const key = readOnly ? (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY) : process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;
  const base = url.replace(/\/$/, "") + "/rest/v1/";
  async function call(method, table, { query = "", body, prefer } = {}) {
    const res = await fetch(base + table + (query ? "?" + query : ""), {
      method, headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", prefer: prefer || "return=representation" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`DB ${method} ${table}: ${res.status} ${await res.text()}`);
    const t = await res.text();
    return t ? JSON.parse(t) : null;
  }
  return {
    select: (t, q) => call("GET", t, { query: q }),
    insert: (t, body) => call("POST", t, { body }),
    upsert: (t, body, onConflict) => call("POST", t, { body, query: `on_conflict=${onConflict}`, prefer: "resolution=merge-duplicates,return=representation" }),
    update: (t, q, body) => call("PATCH", t, { query: q, body }),
  };
}

// DB 쓰기: 2단계에서 붙인다 (사용자 확인 후)
async function writeRecords(d, rec, match) {
  throw new Error("DB 쓰기는 아직 구현 전 (dry-run으로 확인 후 2단계에서 추가)");
}

// ---------- main ----------
async function main() {
  log(`dry-run=${DRY} limit=${LIMIT} pages=${PAGES} cache=${CACHE || "-"} ids=${ONLY.join(",") || "-"}`);
  const d = DRY ? db(true) : db(false);
  if (!DRY && !d) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_KEY 환경변수 필요");
  if (DRY && !d) log("DB 없음 → 합치기 판정 생략 (SUPABASE_URL + SUPABASE_ANON_KEY 주면 읽기 전용으로 판정)");
  let runId = null;
  if (!DRY) { const [r] = await d.insert("collect_runs", { vendor_id: VENDOR }); runId = r.id; }
  try {
    // 1) 목록 최대 3페이지
    const all = [];
    for (let page = 1; page <= PAGES; page++) {
      const json = await fetchListPage(page);
      if (!json) break;
      const r = json.result || {};
      const items = r.result || [];
      all.push(...items);
      const pageCount = r.paging?.pageCount ?? 1;
      log(`목록 ${page}페이지 ${items.length}건 (전체 ${r.paging?.totalItemCount ?? "?"}건, ${pageCount}페이지)`);
      if (page >= pageCount) break;
      if (page === PAGES && pageCount > PAGES) log(`주의: ${pageCount}페이지 중 ${PAGES}페이지까지만 읽음`);
    }
    // 2) 콘서트·팬미팅만, 국내 노출만
    const targets = all.filter((n) => Number(n.subCategoryId) === CONCERT_SUB_CATEGORY)
      .filter((n) => { const ok = n.webExposureYn !== "N"; if (!ok) log(`제외(국내 웹 비노출/글로벌 전용) [${n.noticeId}] ${clean(n.title)}`); return ok; })
      .filter((n) => !ONLY.length || ONLY.includes(String(n.noticeId)));
    log(`목록 ${all.length}건 중 대상 ${targets.length}건 (subCategoryId=${CONCERT_SUB_CATEGORY})`);

    // 3) 새 공지만
    let known = new Set();
    if (d && !DRY) known = new Set((await d.select("vendor_notices", `select=vendor_notice_id&vendor_id=eq.${VENDOR}`)).map((x) => x.vendor_notice_id));
    const fresh = targets.filter((n) => !known.has(String(n.noticeId))).slice(0, LIMIT);
    log(`신규 ${fresh.length}건 (기존 ${known.size}건 제외)`);

    // 4) 파싱 + 합치기 판정
    const existing = d ? await loadExistingShows(d) : [];
    const results = [];
    for (const n of fresh) {
      const rec = buildRecords(n);
      const match = matchShow(rec, existing);
      if (match.verdict === "candidate") { rec.notice.parse_status = "needs_review"; rec.notice.parse_error = [rec.notice.parse_error, `합치기 후보: ${match.show.title} (${match.show.id})`].filter(Boolean).join("; "); }
      if (!DRY) { const w = await writeRecords(d, rec, match); log(`저장 [${n.noticeId}] ${rec.show.title} → ${w}`); }
      results.push({ ...rec, match: match.verdict === "new" ? { verdict: "new" } : { verdict: match.verdict, existing: { id: match.show.id, title: match.show.title, venue: match.show.venue, first_date: match.show.first_date }, venueMatch: match.venueMatch, dateMatch: match.dateMatch, titleSim: match.sim } });
    }
    if (DRY) console.log(JSON.stringify(results.map(({ notice, warnings, ...r }) => ({ notice: { ...notice, raw: undefined }, ...r })), null, 2));
    if (!DRY) await d.update("collect_runs", `id=eq.${runId}`, { finished_at: new Date().toISOString(), status: "ok", new_notices: results.length });
    log(`완료: 신규 ${results.length}건, needs_review ${results.filter((r) => r.notice.parse_status !== "ok").length}건, 합치기 ${results.filter((r) => r.match.verdict === "merge").length}건, 후보 ${results.filter((r) => r.match.verdict === "candidate").length}건`);
  } catch (e) {
    if (!DRY && runId) await d.update("collect_runs", `id=eq.${runId}`, { finished_at: new Date().toISOString(), status: "error", error: String(e.message).slice(0, 1000) }).catch(() => {});
    throw e;
  }
}

main().catch((e) => { log("실패:", e.message); process.exit(1); });
