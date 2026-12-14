// 멜론티켓 티켓오픈소식 수집기 — ticketlink.js 구조를 그대로 따른다 (목록 → 새 공지 상세 1회 → 레코드 → 합치기 판정 → DB)
// 사용: node melon.js [--dry-run] [--limit N] [--cache DIR] [--ids 13476,13475] [--force]
//   개인 PC(가정용 IP)에서 실행한다(GitHub 러너·클라우드 IP는 멜론이 HTTP 423으로 막음). 키는 프로젝트 루트 .env(SUPABASE_URL, SUPABASE_SERVICE_KEY).
//   마지막 성공 실행(collect_runs vendor melon, status ok) 후 6시간이 안 지났으면 바로 종료(--force로 무시). 대기 중인 멜론 URL 요청(url_requests)도 같이 처리.
//   목록: POST /csoon/ajax/listTicketOpen.htm (schGcode GENRE_CON_ALL, GENRE_FAN_ALL 각 1~3페이지(10건씩, 모자라면 중단), ticket.melon.com만, 2초 간격)
//   2026-12-14: 목록의 티켓오픈일이 지났어도 버리지 않는다. 상세를 열어 공연일이 하나라도 오늘 이후면 저장, 공연일도 다 지났으면 vendor_notices에 "지남" 메모만 남겨 다음 실행에 다시 열지 않는다
//   공지 상세: /csoon/detail.htm?csoonId=N 1회. 상품 페이지는 열지 않는다. 상품 URL은 bannerLanding('TD','prodId') → /performance/index.htm?prodId=
//   캐시 파일: melon-list-{schGcode}-p1.html, melon-notice-{csoonId}.html
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as tl from "./ticketlink.js";
import { HOLIDAYS } from "./holidays.js";

// 프로젝트 루트 .env → 이미 있는 환경변수는 덮어쓰지 않는다
for (const envPath of [path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".env"), path.resolve(".env")]) {
  if (!fs.existsSync(envPath)) continue;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (!m || line.trim().startsWith("#")) continue;
    if (!process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const VENDOR = "melon";
const MIN_GAP_H = 6;
const BASE = "https://ticket.melon.com";
const LIST_URL = BASE + "/csoon/index.htm";
const LIST_API = BASE + "/csoon/ajax/listTicketOpen.htm";
const NOTICE_URL = (id) => `${BASE}/csoon/detail.htm?csoonId=${id}`;
const PRODUCT_URL = (prodId) => `${BASE}/performance/index.htm?prodId=${prodId}`;
const GENRES = ["GENRE_CON_ALL", "GENRE_FAN_ALL"];
const PAGES = 3; // 장르별 목록 페이지 수
const KST = "+09:00";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const DRY = flag("--dry-run");
const LIMIT = Number(opt("--limit", DRY ? 3 : 25)); // 한 번 실행에 최대 25건(공지 상세 요청 상한), 나머지는 다음 실행
const CACHE = opt("--cache", null);
const ONLY = opt("--ids", "").split(",").map((s) => s.trim()).filter(Boolean);
const FORCE = flag("--force");
const PRODUCT_RE = /^https?:\/\/ticket\.melon\.com\/performance\/index\.htm\?(?:.*&)?prodId=(\d+)/i;
// 방청 신청 공지 거르기(2026-12-14): 제목 "스페이스 공감"/"방청", 본문 "방청 신청/모집/추첨"(티켓 가격 줄이 없을 때)
const AUDIENCE_TITLE = /스페이스\s*공감|방청/;
// 멜론 취소 마감(멜론티켓 공식 안내, 2026-12-14 사용자 확인): 화~토 공연 전일 17:00, 일 공연 전일(토) 11:00, 월 공연 직전 토요일 11:00.
// 공휴일 안내는 없음 → 관람일 또는 마감일이 공휴일이면 비우고 needs_review. DB refund_rules(melon, cancel_deadline, show_weekday)와 같다(22차 SQL)
const DEFAULT_CANCEL_RULES = [0, 1, 2, 3, 4, 5, 6].map((w) => ({ show_weekday: w, enabled: true, offset_days: w === 1 ? -2 : -1, time_of_day: w === 0 || w === 1 ? "11:00" : "17:00" }));
const CANCEL_RULES_QUERY = `select=show_weekday,enabled,offset_days,time_of_day&vendor_id=eq.melon&show_id=is.null&rule_key=eq.cancel_deadline`;
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const addDays = (date, n) => { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekdayOf = (date) => new Date(date + "T00:00:00Z").getUTCDay();
function cancelDeadline(date, rules) {
  const wd = weekdayOf(date);
  const rule = rules.find((r) => r.show_weekday === wd) || rules.find((r) => r.show_weekday == null);
  if (!rule || !rule.enabled || !rule.time_of_day) return { at: null, why: `${WD[wd]}요일 공연 취소 마감 규칙 없음` };
  const dl = addDays(date, rule.offset_days);
  if (HOLIDAYS.has(date) || HOLIDAYS.has(dl)) return { at: null, why: `공휴일 걸림 (공연 ${date}, 마감 ${dl}) → 취소 마감 미정` };
  const t = rule.time_of_day.slice(0, 5);
  return { at: `${dl}T${t}:00${KST}`, label: `취소 마감 (${WD[weekdayOf(dl)]} ${t})` };
}
const AUDIENCE_BODY = /방청\s*(신청|모집|권|객)|추첨\s*(신청|을\s*통해|으로)/;
const log = (...a) => console.error("[melon]", ...a);
const H = { "user-agent": tl.UA, "accept-language": "ko-KR,ko;q=0.9", referer: LIST_URL };

// ---------- fetch (캐시 우선, 2초 간격) ----------
let lastFetch = 0;
async function fetchText(url, cacheName, init) {
  if (CACHE) {
    const p = path.join(CACHE, cacheName);
    if (fs.existsSync(p)) return fs.readFileSync(p, "utf8");
    if (DRY) { log(`캐시에 ${cacheName} 없음 → dry-run이라 요청하지 않음`); return null; }
  }
  const wait = lastFetch + tl.DELAY_MS - Date.now();
  if (wait > 0) await tl.sleep(wait);
  lastFetch = Date.now();
  const res = await fetch(url, { headers: H, ...init });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const t = await res.text();
  if (CACHE) fs.writeFileSync(path.join(CACHE, cacheName), t);
  return t;
}
const fetchList = (g, page = 1) => fetchText(LIST_API, `melon-list-${g}-p${page}.html`, { method: "POST", headers: { ...H, "content-type": "application/x-www-form-urlencoded; charset=UTF-8", "x-requested-with": "XMLHttpRequest" }, body: new URLSearchParams({ schGcode: g, pageIndex: String(page), orderType: "0", schText: "" }) });
const fetchNotice = (id) => fetchText(NOTICE_URL(id), `melon-notice-${id}.html`);
const fetchProduct = (id) => fetchText(PRODUCT_URL(id), `melon-product-${id}.html`);

// 상품 페이지(URL 직접 추가용, 1회) → buildRecords가 받는 (n, det) 모양. 오픈 일정은 상품 페이지에 없어 비운다.
function parseProduct(html, prodId) {
  const title = dec((html.match(/property="og:title"\s+content="([^"]*)"/) || html.match(/<p class="tit">\s*([^<]{2,120}?)\s*</) || [])[1]);
  const venue = dec((html.match(/<span class="place">([\s\S]*?)<\/span>/) || [])[1]).trim() || null;
  const period = dec((html.match(/id="periodInfo"[^>]*>([\s\S]*?)<\/dd>/) || [])[1]).trim(); // "2026.12.24 - 2026.12.26"
  const time = dec((html.match(/class="box_concert_time">([\s\S]*?)<\/div>/) || [])[1]).replace(/공연시간/, "").trim() || null; // "2026년 12월 24일(목) 오후 3시"
  const genreTxt = dec((html.match(/<dt class="tit_info">장르<\/dt>\s*<dd class="txt_info">([^<]*)</) || [])[1]);
  const n = { csoonId: `prod-${prodId}`, genre: /팬/.test(genreTxt) ? "GENRE_FAN_ALL" : "GENRE_CON_ALL", title, open_text: "", reg_date: null, notice_url: PRODUCT_URL(prodId) };
  return { n, det: { prodId, schedules: [], when: period || null, time, venue } };
}

// ---------- 파싱 ----------
const dec = (s) => tl.htmlToText(s || "");
// 목록 HTML 조각 → [{csoonId, title, open_text, reg_date}]
function parseList(html, genre) {
  const out = [];
  for (const li of html.split(/<li>/).slice(1)) {
    const id = (li.match(/csoonId=(\d+)/) || [])[1];
    if (!id) continue;
    out.push({ csoonId: id, genre, title: dec((li.match(/class="tit">\s*([\s\S]*?)<\/a>/) || [])[1]),
      views: +(((li.match(/txt_review">([\d,]+)</) || [])[1] || "").replace(/,/g, "")) || null, // 목록 조회수(인기 기준)
      open_text: dec((li.match(/class="date">([^<]*)</) || [])[1]), reg_date: ((li.match(/txt_date">([^<]*)</) || [])[1] || "").trim().replace(/\./g, "-") || null });
  }
  return out;
}
// "2026년 12월 11일 (금) 18:00" → ISO(+09:00)
function parseKoDateTime(s) {
  const d = (s || "").match(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/); if (!d) return null;
  const t = tl.findTimes(s.slice(d.index + d[0].length));
  const date = `${d[1]}-${String(d[2]).padStart(2, "0")}-${String(d[3]).padStart(2, "0")}`;
  return { date, iso: `${date}T${t[0] || "00:00"}:00${KST}`, date_only: !t.length };
}
// 공지 상세 HTML → {prodId, schedules:[{type, text}], lines:{공연일시, 공연장소, ...}, body}
function parseNotice(html) {
  const prodId = (html.match(/bannerLanding\('TD',\s*'(\d+)'\)/) || [])[1] || null;
  const sched = [];
  for (const m of html.matchAll(/<dl class="schedule_info">([\s\S]*?)<\/dl>/g)) {
    const type = dec((m[1].match(/tit_type">([\s\S]*?)<\/dt>/) || [])[1]).replace(/\s+/g, " ").trim();
    const text = dec((m[1].match(/txt_date">([\s\S]*?)<\/dd>/) || [])[1]).replace(/^:\s*/, "").replace(/\s+/g, " ").trim();
    if (text) sched.push({ type, text });
  }
  const body = dec((html.match(/<div class="wrap_detailview_cont">([\s\S]*?)<!--\s*\/\/wrap_detailview_cont|<div class="wrap_detailview_cont">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/) || [])[1] || html);
  // 줄 머리글은 "공연일시", "공연 일시", "공 연 일 시"처럼 글자 사이 공백이 섞인다 → 글자마다 \s* 허용. 여러 머리글 후보를 차례로
  const line = (...keys) => { for (const k of keys) { const m = body.match(new RegExp(`(?:^|\\n)[^\\n가-힣A-Za-z0-9]*${[...k].join("\\s*")}\\s*[:：]\\s*([^\\n]+)`)); if (m?.[1]?.trim()) return m[1].trim(); } return null; };
  let when = line("공연일시", "공연기간", "공연일정", "공연날짜", "공연일자", "공연일", "일시", "일정");
  // 머리글이 없으면 본문에서 연도 있는 날짜가 든 첫 줄(오픈·예매·신청·접수 줄 제외)
  if (!when) when = body.split("\n").map((l) => l.trim()).find((l) => /\d{4}\s*[년.]\s*\d{1,2}\s*[월.]\s*\d{1,2}/.test(l) && !/오픈|예매|신청|접수|마감|취소|환불|발권/.test(l)) || null;
  return { prodId, schedules: sched, when, time: line("공연시간", "시간"), venue: line("공연장소", "장소", "공연장"), body };
}

// 공지 1건 → 우리 스키마 레코드 (ticketlink.buildRecords와 같은 모양: show, link, show_dates, schedules, notice, first_date/first_at)
function buildRecords(n, det, cancelRules = DEFAULT_CANCEL_RULES) {
  const warnings = [];
  const { title: cleaned, badge } = tl.cleanTitle(n.title);
  const title = cleaned || tl.clean(n.title);
  const genre = n.genre === "GENRE_FAN_ALL" || /팬미팅|팬 미팅|FANMEETING|FAN MEETING|FANCON|팬콘|FAN PARTY/i.test(title) ? "fanmeeting" : "concert";
  const venue = det?.venue ? det.venue.replace(/\s*\(.*$/, "").trim() : null;
  if (!venue) warnings.push("공연장 없음");
  if (tl.isGenericTitle(title)) warnings.push(`제목이 일반 단어("${title}") → 공연 저장 안 함`);
  const show = { title, venue, genre };
  if (!det?.prodId) warnings.push("상품 id 없음 → 상품 URL 대신 공지 URL");
  const noticeUrl = n.notice_url || NOTICE_URL(n.csoonId);
  const link = { vendor_id: VENDOR, vendor_product_id: det?.prodId || null, product_url: det?.prodId ? PRODUCT_URL(det.prodId) : noticeUrl, notice_url: noticeUrl };

  // 티켓오픈일정: 종류 "티켓오픈"/"일반예매" → general, 그 외(팬클럽 선예매 등) → presale(label=종류)
  const schedules = [];
  for (const s of det?.schedules || []) {
    const at = parseKoDateTime(s.text);
    if (!at) { warnings.push(`오픈 일시 해석 실패: "${s.text}"`); continue; }
    const isGeneral = /^(티켓\s*오픈|일반\s*예매|티켓오픈일)?$/.test(s.type.replace(/\s/g, "")) || /일반/.test(s.type);
    schedules.push(isGeneral ? { kind: "general", starts_at: at.iso, label: null, source: "collected" } : { kind: "presale", starts_at: at.iso, label: s.type.replace(/\s*(선예매|예매)?\s*$/, "").trim() || s.type, source: "collected" });
  }
  if (!schedules.some((s) => s.kind === "general")) warnings.push("일반예매 일시 없음");
  const general = schedules.find((s) => s.kind === "general");

  // 회차: "공연일시 : 2026년 12월 24일(목요일) 오후 3시" / "1월 23일(토) 오후 5시, 1월 24일(일) 오후 3시" / "12월 26일 6시 - 9시"
  //  날짜마다 그 뒤(다음 날짜 앞)의 시각을 쓰고, 시각이 없는 날짜는 "공연 시간" 줄 또는 다른 날짜의 시각을 같이 쓴다(메모만, needs_review 아님).
  //  연도 없으면 오픈일 연도. 오전/오후 없는 1~8시는 오후로 본다(새벽 공연은 없다), 9~11시는 needs_review. "~"/"-" 범위는 시작 시각만
  let showDates = [];
  if (det?.when) {
    let w = det.when.replace(/요일/g, "");
    const openYear = general ? general.starts_at.slice(0, 4) : String(new Date().getFullYear());
    if (!/\d{4}\s*년/.test(w)) w = `${openYear}년 ${w}`;
    const dateRe = /(?:(\d{4})\s*[년.]\s*)?(\d{1,2})\s*[월.]\s*(\d{1,2})\s*일?/g;
    const ms = [...w.matchAll(dateRe)].filter((m) => +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31);
    let year = openYear;
    const segs = []; // [{date, times}]
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i]; if (m[1]) year = m[1];
      const date = `${year}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
      const rest = w.slice(m.index + m[0].length, i + 1 < ms.length ? ms[i + 1].index : undefined).replace(/\(\s*[월화수목금토일]\s*\)/g, "").split(/[~∼〜-]/)[0];
      segs.push({ date, src: rest, times: tl.findTimes(rest) });
    }
    const fallbackSrc = det.time || segs.map((s) => s.src).join(" ");
    const fallback = tl.findTimes(fallbackSrc.split(/[~∼〜-]/)[0]);
    const pm = (src, ts) => (/오전|오후|낮|저녁|밤|PM|AM/i.test(src) ? ts : ts.map((t) => (+t.slice(0, 2) >= 1 && +t.slice(0, 2) <= 8 ? String(+t.slice(0, 2) + 12).padStart(2, "0") + t.slice(2) : t)));
    const ambiguous = (src, ts) => !/오전|오후|낮|저녁|밤|PM|AM/i.test(src) && ts.some((t) => +t.slice(0, 2) >= 9 && +t.slice(0, 2) <= 11);
    if (!segs.length) warnings.push(`공연일시 해석 실패: "${det.when}"`);
    let shared = false;
    for (const s of [...new Map(segs.map((x) => [x.date, x])).values()]) {
      let src = s.src, times = s.times;
      if (!times.length && fallback.length) { src = fallbackSrc; times = fallback; shared = true; }
      if (!times.length) { showDates.push({ date: s.date, starts_at: `${s.date}T00:00:00${KST}`, date_only: true }); continue; }
      if (ambiguous(src, times)) warnings.push(`공연 시각 오전/오후 불명확: "${src.trim()}"`);
      for (const t of [...new Set(pm(src, times))]) showDates.push({ date: s.date, starts_at: `${s.date}T${t}:00${KST}`, date_only: false });
    }
    if (segs.length && showDates.every((x) => x.date_only)) warnings.push("공연 시각 없음 → 시각 미정");
    if (shared && segs.length > 1) warnings.push("여러 날짜에 같은 시각 적용(메모)");
  } else warnings.push("공연일시 없음");
  // 취소 마감: 회차마다 공연 요일 규칙(cancelDeadline). 공휴일에 걸리면 비우고 needs_review
  for (const x of showDates) {
    const c = cancelDeadline(x.date, cancelRules);
    if (c.at) schedules.push({ kind: "cancel_deadline", starts_at: c.at, label: c.label, source: "computed", rule_key: "cancel_deadline", for_show_date: x.starts_at });
    else warnings.push(`회차 ${x.date} 취소 마감 비움: ${c.why}`);
  }

  const notice = {
    vendor_id: VENDOR, vendor_notice_id: String(n.csoonId), title: tl.clean(n.title), notice_url: noticeUrl,
    badge, posted_at: n.reg_date, open_at: general?.starts_at || null,
    parse_status: warnings.some((x) => !/\(메모\)$/.test(x)) || !showDates.length ? "needs_review" : "ok", parse_error: warnings.join("; ") || null, // 메모만 있으면 ok
    raw: { list: n, prodId: det?.prodId || null, schedules: det?.schedules || [], when: det?.when || null, time: det?.time || null, venue: det?.venue || null, body: (det?.body || "").slice(0, 3000) || null }, // 본문 앞부분도 저장(needs_review 원인 확인용)
  };
  const first = showDates[0];
  return { notice, show, link, show_dates: showDates.map(({ date, ...x }) => x), schedules, first_date: first?.date || null, first_at: first && !first.date_only ? first.starts_at : null, warnings };
}

// ---------- main ----------
async function main() {
  log(`dry-run=${DRY} limit=${LIMIT} cache=${CACHE || "-"} ids=${ONLY.join(",") || "-"}`);
  const d = DRY ? tl.db(true) : tl.db(false);
  if (!DRY && !d) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_KEY 환경변수 필요");
  let runId = null;
  if (!DRY && !FORCE) { // 6시간 가드
    const [last] = await d.select("collect_runs", `select=finished_at&vendor_id=eq.${VENDOR}&status=eq.ok&order=finished_at.desc&limit=1`);
    if (last?.finished_at && Date.now() - new Date(last.finished_at).getTime() < MIN_GAP_H * 3600e3) { log(`마지막 수집 ${last.finished_at} 후 ${MIN_GAP_H}시간 안 지남 → 종료`); return; }
  }
  if (!DRY) { const [r] = await d.insert("collect_runs", { vendor_id: VENDOR }); runId = r.id; }
  try {
    const all = [];
    for (const g of GENRES) for (let page = 1; page <= PAGES; page++) {
      const html = await fetchList(g, page); if (!html) break;
      const items = parseList(html, g).filter((n) => !all.some((x) => x.csoonId === n.csoonId));
      log(`목록 ${g} ${page}페이지 ${items.length}건`); all.push(...items);
      if (items.length < 10) break; // 마지막 페이지
    }
    const today = tl.kstDate(new Date());
    // 목록의 티켓오픈일이 지났어도 버리지 않는다(공연일은 상세에서 본다). 이미 본 공지(저장·지남 메모 포함)는 vendor_notices로 제외
    const targets = all.filter((n) => !ONLY.length || ONLY.includes(n.csoonId));
    log(`대상 ${targets.length}건`);
    let known = new Set();
    if (d && !DRY) known = new Set((await d.select("vendor_notices", `select=vendor_notice_id&vendor_id=eq.${VENDOR}`)).map((x) => x.vendor_notice_id));
    const fresh = targets.filter((n) => !known.has(n.csoonId)).slice(0, LIMIT);
    log(`신규 ${fresh.length}건 (기존 ${known.size}건 제외)`);
    const existing = d ? await tl.loadExistingShows(d) : [];
    const decided = d && !DRY ? await tl.loadDecisions(d) : new Set();
    let cancelRules = DEFAULT_CANCEL_RULES;
    if (d) { try { const rows = await d.select("refund_rules", CANCEL_RULES_QUERY); if (rows.length) cancelRules = rows; } catch (e) { log("refund_rules 조회 실패(22차 SQL 전?) → 기본값:", e.message); } }
    log(`취소 마감 규칙 ${cancelRules === DEFAULT_CANCEL_RULES ? "기본값" : "DB"} ${cancelRules.length}행`);
    const results = [];
    const skipNotice = async (n, rec, why) => { log(`제외 [${n.csoonId}] ${rec.show.title} — ${why}`); if (!DRY) await d.insert("vendor_notices", { ...rec.notice, parse_status: "ok", parse_error: `${why} → 저장 안 함` }).catch((e) => log("제외 기록 실패:", e.message)); };
    for (const n of fresh) {
      // 방청 신청 공지(EBS 스페이스 공감 등)는 공연 티켓이 아니다: 제목으로 걸리면 상세도 열지 않는다
      if (AUDIENCE_TITLE.test(n.title)) { await skipNotice(n, buildRecords(n, null), "방청 신청 공지(제목)"); continue; }
      const html = await fetchNotice(n.csoonId); // 공지 상세 1회
      const det = html ? parseNotice(html) : null;
      const rec = buildRecords(n, det, cancelRules);
      if (det && AUDIENCE_BODY.test(det.body) && !/티켓\s*가격|가격\s*[:：]/.test(det.body)) { await skipNotice(n, rec, "방청·추첨 신청 공지(본문)"); continue; }
      // 공연일을 못 읽었고 오픈 일시가 전부 30일 넘게 지났으면 지난 공연으로 본다(오래된 공지가 needs_review로 쌓이지 않게)
      const opens = rec.schedules.map((s) => s.starts_at.slice(0, 10));
      if (det && !rec.show_dates.length && opens.length && opens.every((x) => x < tl.kstDate(new Date(Date.now() - 30 * 864e3)))) { await skipNotice(n, rec, `공연일 미확인·오픈 ${opens.sort().pop()} 30일 넘게 지남`); continue; }
      // 공연일이 하나라도 오늘 이후면 저장. 공연일을 알았는데 전부 지났으면 저장하지 않고 vendor_notices에 "지남" 메모만(다음 실행에서 다시 열지 않게). 공연일을 못 읽었으면 저장(needs_review)
      const future = !rec.show_dates.length || rec.show_dates.some((x) => x.starts_at.slice(0, 10) >= today);
      if (det && !future) {
        log(`지남 [${n.csoonId}] ${rec.show.title} (공연일 ${rec.show_dates.map((x) => x.starts_at.slice(0, 10)).join(",")})`);
        if (!DRY) await d.insert("vendor_notices", { ...rec.notice, parse_status: "ok", parse_error: "공연일 모두 지남 → 저장 안 함" }).catch((e) => log("skipped 기록 실패:", e.message));
        continue;
      }
      if (!det) { rec.notice.parse_status = "needs_review"; rec.notice.parse_error = [rec.notice.parse_error, "공지 상세 미수집(캐시 없음)"].filter(Boolean).join("; "); }
      let match = tl.matchShow(rec, existing, VENDOR);
      if (match.verdict === "candidate" && d) {
        const known2 = await d.select("show_links", `select=show_id&vendor_id=eq.${VENDOR}&product_url=eq.${encodeURIComponent(rec.link.product_url)}`);
        if (known2[0] && decided.has(`${known2[0].show_id}|${match.show.id}`)) match = { verdict: "new" };
      }
      if (match.verdict === "candidate") { rec.notice.parse_status = "needs_review"; rec.notice.parse_error = [rec.notice.parse_error, `합치기 후보: ${match.show.title} (${match.show.id})`].filter(Boolean).join("; "); }
      if (tl.isGenericTitle(rec.show.title)) { // 공연명을 못 얻음: 공연 없이 공지만 needs_review
        log(`보류 [${n.csoonId}] 제목 일반 단어 "${rec.show.title}" → 공지만 needs_review`);
        if (!DRY) await d.upsert("vendor_notices", { ...rec.notice, parse_status: "needs_review", detail_fetched_at: new Date().toISOString() }, "vendor_id,vendor_notice_id");
        results.push({ ...rec, match: { verdict: "held" } }); continue;
      }
      if (!DRY) { const w = await tl.writeRecords(d, rec, match, VENDOR); log(`저장 [${n.csoonId}] ${rec.show.title} → ${w}`); }
      results.push({ ...rec, match: match.verdict === "new" ? { verdict: "new" } : { verdict: match.verdict, existing: { id: match.show.id, title: match.show.title, venue: match.show.venue, first_date: match.show.first_date }, venueMatch: match.venueMatch, dateMatch: match.dateMatch, timeMatch: match.timeMatch, titleSim: match.sim } });
    }
    if (DRY) console.log(JSON.stringify(results.map(({ notice, warnings, ...r }) => ({ notice: { ...notice, raw: undefined }, ...r })), null, 2));
    if (!DRY) await processUrlRequests(d, existing, cancelRules);
    // 시간 미정 재확인: 상품 페이지(공연시간 문구)를 다시 읽는다. 최대 10개, 하루 1번, 2초 간격(fetchText)
    if (!DRY) await tl.recheckTimeless(d, { vendor: VENDOR, limit: 10, log, fetchRec: async (show, link) => {
      const pid = link.vendor_product_id || (link.product_url.match(/prodId=(\d+)/) || [])[1]; if (!pid) return null;
      const { n, det } = parseProduct(await fetchProduct(pid), pid);
      return buildRecords(n, det, cancelRules);
    } });
    if (!DRY) await updateViews(d, all);
    if (!DRY) {
      await d.update("collect_runs", `id=eq.${runId}`, { finished_at: new Date().toISOString(), status: "ok", new_notices: results.length });
      await d.update("vendors", `id=eq.${VENDOR}`, { last_collected_at: new Date().toISOString() }).catch((e) => log("vendors.last_collected_at 갱신 실패(13차 SQL 필요?):", e.message));
    }
    log(`완료: 신규 ${results.length}건, needs_review ${results.filter((r) => r.notice.parse_status !== "ok").length}건, 합치기 ${results.filter((r) => r.match.verdict === "merge").length}건, 후보 ${results.filter((r) => r.match.verdict === "candidate").length}건`);
  } catch (e) {
    if (!DRY && runId) await d.update("collect_runs", `id=eq.${runId}`, { finished_at: new Date().toISOString(), status: "error", error: String(e.message).slice(0, 1000) }).catch(() => {});
    throw e;
  }
}
// 목록 조회수 → 그 공지의 공연(shows.melon_views). 목록에 보이는 공지만, 추가 요청 없음. 16차 SQL 전이면 경고만
async function updateViews(d, all) {
  const withViews = all.filter((n) => n.views != null);
  if (!withViews.length) return;
  const rows = await d.select("vendor_notices", `select=vendor_notice_id,show_id&vendor_id=eq.${VENDOR}&show_id=not.is.null&vendor_notice_id=in.(${withViews.map((n) => n.csoonId).join(",")})`);
  const byShow = new Map();
  for (const r of rows) { const v = withViews.find((n) => n.csoonId === r.vendor_notice_id).views; byShow.set(r.show_id, Math.max(byShow.get(r.show_id) || 0, v)); }
  const at = new Date().toISOString();
  try {
    for (const [id, v] of byShow) await d.update("shows", `id=eq.${id}`, { melon_views: v, melon_views_at: at });
    log(`조회수 갱신 ${byShow.size}개 공연`);
  } catch (e) { log("조회수 갱신 실패(16차 SQL 필요?):", e.message); }
}

// 대기 중인 멜론 URL 직접 추가 요청: 상품 페이지 1회 → 공연·회차(오픈 일정 없음) → 합치기 판정 → 저장
async function processUrlRequests(d, existing, cancelRules = DEFAULT_CANCEL_RULES) {
  const pending = await d.select("url_requests", `select=id,url&status=eq.pending&vendor_id=eq.${VENDOR}&order=created_at.asc&limit=10`);
  if (!pending.length) return;
  log(`멜론 URL 요청 ${pending.length}건`);
  for (const r of pending) {
    let out;
    try {
      const prodId = (r.url.match(PRODUCT_RE) || [])[1];
      if (!prodId) out = { status: "unsupported", result: "멜론 상품 URL(ticket.melon.com/performance/index.htm?prodId=…)만 처리합니다" };
      else {
        const known = await d.select("show_links", `select=show_id&vendor_id=eq.${VENDOR}&product_url=eq.${encodeURIComponent(PRODUCT_URL(prodId))}`);
        if (known[0]) out = { status: "done", show_id: known[0].show_id, result: "이미 있는 공연(링크 있음)" };
        else {
          const { n, det } = parseProduct(await fetchProduct(prodId), prodId);
          const rec = buildRecords(n, det, cancelRules);
          if (!rec.show.title) throw new Error("상품 페이지에서 제목을 못 찾음");
          const match = tl.matchShow(rec, existing, VENDOR);
          if (match.verdict === "candidate") { rec.notice.parse_status = "needs_review"; rec.notice.parse_error = [rec.notice.parse_error, `합치기 후보: ${match.show.title} (${match.show.id})`].filter(Boolean).join("; "); }
          const w = await tl.writeRecords(d, rec, match, VENDOR);
          out = { status: "done", show_id: (w.match(/show ([0-9a-f-]{36})/) || [])[1] || null, result: `멜론 ${rec.show.title} → ${w}` };
          existing.splice(0, existing.length, ...(await tl.loadExistingShows(d)));
        }
      }
    } catch (e) { out = { status: "failed", result: `처리 실패: ${String(e.message).slice(0, 300)}` }; }
    await d.update("url_requests", `id=eq.${r.id}`, { status: out.status, result: out.result, show_id: out.show_id || null, processed_at: new Date().toISOString() });
    log(`[${out.status}] ${r.url} — ${out.result}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { log("실패:", e.message); process.exit(1); });
export { parseList, parseNotice, parseProduct, buildRecords, cancelDeadline, DEFAULT_CANCEL_RULES, PRODUCT_URL, NOTICE_URL, PRODUCT_RE, VENDOR as MELON_VENDOR };
