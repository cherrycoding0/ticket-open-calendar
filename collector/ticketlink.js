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
import { fileURLToPath } from "node:url";
import { HOLIDAYS, HOLIDAY_YEARS } from "./holidays.js";

const VENDOR = "ticketlink";
// 취소 마감 기본값(refund_rules 티켓링크 cancel_deadline과 같다): 관람일 1일 전 17:00, 요일 예외 없음. 연휴 예외는 코드(cancelDeadline)에서.
const DEFAULT_CANCEL_RULE = { enabled: true, offset_days: -1, time_of_day: "17:00" };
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

// "17시" / "오후 5시" / "17:00" / "19시 30분" / "6PM" / "2PM / 6PM (KST)" / "오후 1시, 5시"(오후가 뒤 시각에도 이어짐) → "HH:MM" 목록. "1시간"은 시각 아님
function findTimes(s) {
  const out = [];
  const re = /(오전|오후|낮|저녁|밤)?\s*(\d{1,2})(?:\s*:\s*(\d{2})(?:\s*([AP]M)\b)?|\s*([AP]M)\b|\s*시(?!간)(?:\s*(\d{1,2})\s*분)?)/gi;
  let m, carry = null; // 같은 문장 안에서 앞의 오전/오후를 뒤의 맨 숫자 시각에 이어 적용
  while ((m = re.exec(s))) {
    let hh = +m[2]; const mm = +(m[3] ?? m[6] ?? 0);
    const ap = (m[4] || m[5] || "").toUpperCase();
    if (hh > 24 || mm > 59) continue;
    const pre = m[1] || (ap ? null : carry);
    if (m[1]) carry = m[1]; else if (ap) carry = null;
    if (ap === "PM" && hh < 12) hh += 12;
    if (ap === "AM" && hh === 12) hh = 0;
    if ((pre === "오후" || pre === "저녁" || pre === "밤") && hh < 12) hh += 12;
    if (pre === "오전" && hh === 12) hh = 0;
    out.push(`${pad(hh)}:${pad(mm)}`);
  }
  return out;
}

// ---------- 시간 미정 재확인 (NOL·티켓링크·멜론 공용) ----------
// 이 예매처에 링크된 공연 중 date_only 회차가 미래에 있고 24시간 안에 다시 본 적 없는 것 최대 limit개(shows.time_checked_at, 17차 SQL).
// fetchRec(show, link) → 그 예매처의 rec(buildRecords 결과) 또는 null(원문 없음). 시각을 찾으면 회차를 채우고(time_source=vendor) 그 회차의 취소 마감을 다시 계산.
// locked 회차, admin이 고친 일정(locked 또는 source가 collected/computed가 아님)은 건드리지 않는다. 결과와 무관하게 time_checked_at을 지금으로.
async function recheckTimeless(d, { vendor, limit = 10, fetchRec, log = console.error }) {
  const today = kstDate(new Date()), since = new Date(Date.now() - 24 * 3600e3).toISOString();
  let targets;
  try {
    targets = await d.select("shows", `select=id,title,time_checked_at,show_links!inner(vendor_id,product_url,vendor_product_id),show_dates!inner(id,starts_at,date_only,locked)&show_links.vendor_id=eq.${vendor}&show_dates.date_only=eq.true&show_dates.starts_at=gte.${encodeURIComponent(today + "T00:00:00+09:00")}&merged_into_id=is.null&hidden=eq.false&or=(time_checked_at.is.null,time_checked_at.lt.${encodeURIComponent(since)})&order=time_checked_at.asc.nullsfirst&limit=${limit}`);
  } catch (e) { log(`시간 미정 재확인 생략(17차 SQL shows.time_checked_at 필요?): ${String(e.message).slice(0, 140)}`); return; }
  log(`시간 미정 재확인 대상 ${targets.length}건`);
  for (const show of targets) {
    const link = show.show_links.find((l) => l.vendor_id === vendor);
    let filled = 0, added = 0, cancels = 0, note = "";
    try {
      const rec = await fetchRec(show, link);
      if (!rec) note = "원문 없음";
      else {
        const timed = rec.show_dates.filter((x) => !x.date_only);
        const byDay = new Map();
        for (const x of timed) { const k = kstDate(x.starts_at); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(x); }
        const dateIds = new Map(); // 채워진 회차: starts_at epoch → show_dates.id (취소 마감 연결)
        for (const row of show.show_dates.filter((r) => r.date_only && !r.locked)) {
          const xs = byDay.get(kstDate(row.starts_at)); if (!xs?.length) continue;
          const [first, ...rest] = xs;
          await d.update("show_dates", `id=eq.${row.id}`, { starts_at: first.starts_at, date_only: false, time_source: vendor }); filled++;
          dateIds.set(new Date(first.starts_at).getTime(), row.id);
          for (const x of rest) { const [r] = await d.upsert("show_dates", [{ show_id: show.id, starts_at: x.starts_at, date_only: false, time_source: vendor }], "show_id,starts_at"); added++; dateIds.set(new Date(x.starts_at).getTime(), r.id); }
        }
        if (dateIds.size) {
          const existing = await d.select("schedules", `select=id,show_date_id,locked,source&show_id=eq.${show.id}&vendor_id=eq.${vendor}&kind=eq.cancel_deadline`);
          for (const s of rec.schedules.filter((s) => s.kind === "cancel_deadline" && s.for_show_date)) {
            const sdId = dateIds.get(new Date(s.for_show_date).getTime()); if (!sdId) continue;
            const ex = existing.find((e) => e.show_date_id === sdId);
            if (ex) { if (ex.locked || !["collected", "computed"].includes(ex.source)) continue; await d.update("schedules", `id=eq.${ex.id}`, { starts_at: s.starts_at, label: s.label }); }
            else await d.insert("schedules", { show_id: show.id, vendor_id: vendor, kind: "cancel_deadline", starts_at: s.starts_at, label: s.label ?? null, source: s.source || "computed", rule_key: s.rule_key ?? null, show_date_id: sdId });
            cancels++;
          }
        }
        if (!filled) note = timed.length ? "원문 시각의 날짜가 회차와 안 맞음" : "원문에도 시각 없음";
      }
    } catch (e) { note = `실패: ${String(e.message).slice(0, 120)}`; }
    await d.update("shows", `id=eq.${show.id}`, { time_checked_at: new Date().toISOString() });
    log(`재확인 [${vendor}] ${String(show.title).slice(0, 30)} → 채움 ${filled}, 추가 ${added}, 취소 마감 ${cancels}${note ? " · " + note : ""}`);
  }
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

// ---------- 취소 마감 ----------
// 규칙: 관람일 1일 전 17:00, 요일 예외 없음(일요일 공연도 토 17:00).
// 연휴 예외: 관람일이 "공휴일을 하나 이상 포함한 휴일 묶음"(주말+공휴일이 이어진 구간) 안이거나 그 다음날이면 묶음 시작일 1일 전 17:00.
// 평범한 주말은 공휴일이 없으니 묶음이 아니다. 판단이 애매하면(공휴일 목록 없는 해, 묶음이 5일 초과) 비우고 사유를 돌려준다.
const isOffDay = (d) => HOLIDAYS.has(d) || weekdayOf(d) === 0 || weekdayOf(d) === 6;
function holidayBlockOf(d) {
  if (!isOffDay(d)) return null;
  let a = d, b = d;
  while (isOffDay(addDays(a, -1))) a = addDays(a, -1);
  while (isOffDay(addDays(b, 1))) b = addDays(b, 1);
  let has = false, n = 0;
  for (let x = a; x <= b; x = addDays(x, 1)) { n++; if (HOLIDAYS.has(x)) has = true; }
  return has ? { start: a, end: b, days: n } : null;
}
function cancelDeadline(date, rule) {
  if (!rule || !rule.enabled || !rule.time_of_day) return { at: null, why: "취소 마감 규칙 없음/비활성" };
  if (!HOLIDAY_YEARS.has(date.slice(0, 4)) || !HOLIDAY_YEARS.has(addDays(date, -1).slice(0, 4))) return { at: null, why: `${date.slice(0, 4)}년 공휴일 목록 없음` };
  const blk = holidayBlockOf(date) || holidayBlockOf(addDays(date, -1));
  if (blk && blk.days > 5) return { at: null, why: `연휴 ${blk.start}~${blk.end} (${blk.days}일) 판단 애매` };
  const base = blk ? blk.start : date;
  const dl = addDays(base, rule.offset_days);
  const hhmm = rule.time_of_day.slice(0, 5);
  return { at: `${dl}T${hhmm}:00${KST}`, label: `취소 마감 (${WD[weekdayOf(dl)]} ${hhmm}${blk ? `, 연휴 ${blk.start}~${blk.end} 전` : ""})` };
}

// ---------- 공지 1건 → 레코드 ----------
const clean = (s) => (s || "").replace(/<[^>]+>/g, "").replace(/​/g, "").replace(/\s+/g, " ").trim();
// 공연명이 아닌 일반 단어 제목("공연정보", "단독판매", "티켓오픈 안내", "안내", 빈 값 등). 이런 제목이면 공연을 만들지 않고 공지만 needs_review로 남긴다(2026-12-14)
const GENERIC_TITLE = /^\s*[\[(<〈【]?\s*(공연\s*정보|단독\s*판매|티켓\s*오픈(\s*안내)?|오픈\s*안내|예매\s*안내|안내|공지(\s*사항)?|티켓|공연|콘서트|팬미팅|선예매|일반\s*예매|티켓팅|티켓\s*판매)?\s*[\])>〉】]?\s*$/i;
const isGenericTitle = (t) => GENERIC_TITLE.test(t || "");
function cleanTitle(raw) {
  let t = clean(raw);
  const badge = (t.match(/^\[([^\]]+)\]/) || [])[1] || null;
  t = t.replace(/^\[[^\]]+\]\s*/, "").replace(/\s*(티켓\s*오픈\s*안내|티켓\s*오픈|예매\s*안내)\s*$/i, "").trim();
  return { title: t, badge }; // t가 비면("[단독판매] 티켓오픈 안내"처럼 제목에 공연명이 없음) buildRecords가 본문에서 공연명을 찾는다
}

function buildRecords(n, cancelRule) {
  const warnings = [];
  let { title, badge } = cleanTitle(n.title);
  const text = htmlToText(n.content);
  if (!title) { // 제목에 공연명이 없으면 본문의 "공연명:" 또는 "티켓오픈 안내입니다" 바로 윗줄
    // 순서: "공연명: X" → 같은 줄 "<X> 티켓오픈 안내입니다" → 윗줄 "X\n티켓오픈 안내입니다"
    const sameLine = (text.match(/^[ \t\u200b]*(.+?)[ \t\u200b]*티켓\s*오픈\s*안내\s*입니다/m) || [])[1];
    const fromBody = (text.match(/공연명\s*[:：]\s*(.+)/) || [])[1] || (sameLine && sameLine.replace(/^[<〈《「]|[>〉》」]$/g, "").trim()) || (text.match(/\n[ \t\u200b]*([^\n]*\S)[ \t\u200b]*\n[ \t\u200b]*티켓\s*오픈\s*안내입니다/) || [])[1];
    // 보조 규칙: 빈 줄·인사말·"티켓"/"안내" 줄을 뺀 첫 줄
    const firstLine = fromBody ? null : text.split("\n").map((l) => l.replace(/\u200b/g, "").trim()).find((l) => l && !/안녕하세요|티켓링크|티켓\s*오픈|안내|^[\[\-■●▶]/.test(l));
    const picked = fromBody || firstLine;
    title = (picked || "").replace(/[\u200b\s]+/g, " ").trim() || badge || clean(n.title); // 본문 공연명은 태그 제거(clean) 없이 — "<Wish>" 같은 꺾쇠 부제 보존
    if (!picked) warnings.push("공연명을 제목·본문에서 못 찾음"); else if (!fromBody) warnings.push(`공연명을 본문 첫 줄로 추정: ${title}`);
  }
  if (isGenericTitle(title)) warnings.push(`제목이 일반 단어("${title}") → 공연 저장 안 함`);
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
  // 취소 마감: 회차마다 계산(관람일 1일 전 17:00, 연휴 예외). 못 정하면 비우고 needs_review
  for (const d of showDates) {
    const c = cancelDeadline(d.date, cancelRule);
    if (c.at) schedules.push({ kind: "cancel_deadline", starts_at: c.at, label: c.label, source: "computed", rule_key: "cancel_deadline", for_show_date: d.starts_at });
    else warnings.push(`회차 ${d.date} 취소 마감 비움: ${c.why}`);
  }

  const notice = {
    vendor_id: VENDOR, vendor_notice_id: String(n.noticeId), title: clean(n.title), notice_url: NOTICE_URL(n.noticeId),
    badge, posted_at: n.registerDatetime ? (typeof n.registerDatetime === "number" ? kstDate(n.registerDatetime) : String(n.registerDatetime).slice(0, 10)) : null, open_at: openAt,
    parse_status: warnings.length ? "needs_review" : "ok", parse_error: warnings.join("; ") || null,
    raw: { ...n, content: undefined, contentEng: undefined, contentJa: undefined, contentZh: undefined, noticeList: undefined, body_text: text },
  };
  const first = showDates[0];
  return { notice, show, link, show_dates: showDates.map(({ date, ...x }) => x), schedules, first_date: first?.date || null, first_at: first && !first.date_only ? first.starts_at : null, warnings };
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
  const rows = await d.select("shows", "select=id,title,venue,show_dates(starts_at,date_only),show_links(vendor_id)&merged_into_id=is.null");
  return rows.map((s) => {
    const dates = (s.show_dates || []).slice().sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
    return {
      id: s.id, title: s.title, venue: s.venue, vendors: (s.show_links || []).map((l) => l.vendor_id),
      first_date: dates[0] ? kstDate(dates[0].starts_at) : null,
      first_at: dates[0] && !dates[0].date_only ? new Date(dates[0].starts_at).getTime() : null,
    };
  });
}

// 판정: merge(확실) / candidate(애매, 따로 넣고 표시) / new
//  merge: 공연장·첫 공연일 일치 & 제목 유사도≥0.45, 또는 첫 회차 날짜+시각 일치 & 제목 유사도≥0.85(공연장 표기가 달라도),
//         또는 한쪽 회차가 시간 미정이면 날짜 일치 & 제목 유사도≥0.85
function matchShow(rec, existing, vendor = VENDOR) {
  const v = normVenue(rec.show.venue), t = normTitle(rec.show.title);
  let best = null;
  for (const e of existing) {
    if (e.vendors.includes(vendor)) continue; // 이미 이 예매처 링크가 있는 공연은 product_url로 찾는다
    const ev = normVenue(e.venue);
    const venueMatch = !!(v && ev && (v === ev || v.includes(ev) || ev.includes(v)));
    const dateMatch = !!(rec.first_date && e.first_date && rec.first_date === e.first_date);
    const timeMatch = !!(rec.first_at && e.first_at && new Date(rec.first_at).getTime() === e.first_at);
    const sim = dice(t, normTitle(e.title));
    const oneSideDateOnly = !rec.first_at || !e.first_at; // 한쪽 회차가 시간 미정이면 날짜 일치로 본다
    let verdict = "new";
    if ((venueMatch && dateMatch && sim >= 0.45) || (timeMatch && sim >= 0.85) || (oneSideDateOnly && dateMatch && sim >= 0.85)) verdict = "merge";
    else if ((venueMatch && dateMatch) || (dateMatch && sim >= 0.6) || (venueMatch && sim >= 0.6)) verdict = "candidate";
    if (verdict === "new") continue;
    const score = (venueMatch ? 1 : 0) + (dateMatch ? 1 : 0) + (timeMatch ? 0.5 : 0) + sim;
    if (!best || score > best.score) best = { verdict, score, show: e, venueMatch, dateMatch, timeMatch, sim: +sim.toFixed(2) };
  }
  return best || { verdict: "new" };
}

// admin이 "다른 공연"으로 답한 쌍(merge_decisions): "a|b" 양방향
async function loadDecisions(d) {
  const rows = await d.select("merge_decisions", "select=show_id,other_show_id").catch((e) => { log("merge_decisions 조회 실패(7차 SQL 전?):", e.message.slice(0, 80)); return []; });
  const s = new Set();
  for (const r of rows) { s.add(`${r.show_id}|${r.other_show_id}`); s.add(`${r.other_show_id}|${r.show_id}`); }
  return s;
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

// 취소 마감 규칙: 공연별 덮어쓰기(show_id) > 예매처 기본값(show_id null) > 코드 기본값
async function cancelRuleFor(d, showId) {
  if (!d) return DEFAULT_CANCEL_RULE;
  const q = (cond) => d.select("refund_rules", `select=enabled,offset_days,time_of_day&vendor_id=eq.${VENDOR}&rule_key=eq.cancel_deadline&show_weekday=is.null&${cond}`);
  if (showId) { const r = await q(`show_id=eq.${showId}`); if (r.length) return r[0]; }
  const r = await q("show_id=is.null");
  return r[0] || DEFAULT_CANCEL_RULE;
}

// DB 쓰기.
//  - product_url로 이미 아는 공연: 다시 수집 (티켓링크만 걸린 공연=own, 다른 예매처와 합쳐진 공연=merged)
//  - merge 판정: 기존 공연에 show_links + 티켓링크 일정(오픈, 예매처별 취소 마감) 추가. 공연장·제목은 기존 것 유지, 시간 미정 회차만 채움
//  - 그 외: 공연 생성
//  locked 행, source가 collected/computed가 아닌 행(admin 수정)은 덮어쓰지 않는다. schedules 키에 vendor_id를 넣어 NOL 행과 섞이지 않게 한다.
async function writeRecords(d, rec, match, vendor = VENDOR) {
  const now = new Date().toISOString();
  const found = await d.select("show_links", `select=show_id,shows!inner(merged_into_id)&vendor_id=eq.${vendor}&product_url=eq.${encodeURIComponent(rec.link.product_url)}`);
  let showId, mode;
  if (found.length) {
    showId = found[0].shows?.merged_into_id || found[0].show_id;
    const links = await d.select("show_links", `select=vendor_id&show_id=eq.${showId}`);
    mode = links.every((l) => l.vendor_id === vendor) ? "own" : "merged";
    await d.update("shows", `id=eq.${showId}`, { last_collected_at: now });
  } else if (match.verdict === "merge") {
    showId = match.show.id; mode = "merged";
    await d.insert("show_links", { ...rec.link, show_id: showId });
    await d.update("shows", `id=eq.${showId}`, { last_collected_at: now });
  } else {
    const [s] = await d.insert("shows", { ...rec.show, last_collected_at: now });
    showId = s.id; mode = "own";
    await d.insert("show_links", { ...rec.link, show_id: showId });
  }

  // 회차. own: (show_id, starts_at) upsert. merged: 기존 회차에 대응시키고, 기존 회차가 시간 미정이면 티켓링크 시각으로 채운다(time_source=ticketlink).
  //  date_only=false인 기존 행(원본 시각 또는 admin 입력)은 건드리지 않는다. 기존에 없는 날짜는 추가한다.
  const dateIds = new Map(); // key: epoch ms 또는 KST 날짜
  const remember = (r) => { dateIds.set(new Date(r.starts_at).getTime(), r.id); if (!dateIds.has(kstDate(r.starts_at))) dateIds.set(kstDate(r.starts_at), r.id); };
  const current = await d.select("show_dates", `select=id,starts_at,date_only,locked&show_id=eq.${showId}`);
  for (const r of current) remember(r);
  const toUpsert = [];
  for (const x of rec.show_dates) {
    const sameDay = current.find((r) => kstDate(r.starts_at) === kstDate(x.starts_at));
    if (!sameDay) { toUpsert.push(mode === "own" ? x : { ...x, time_source: vendor }); continue; }
    if (sameDay.locked) continue; // admin이 고친 회차(7차 SQL locked)는 덮어쓰지 않는다
    if (sameDay.date_only && !x.date_only && mode === "merged") {
      await d.update("show_dates", `id=eq.${sameDay.id}`, { starts_at: x.starts_at, date_only: false, time_source: vendor });
      sameDay.starts_at = x.starts_at; sameDay.date_only = false; remember(sameDay);
    } else if (mode === "own" && !x.date_only && !current.some((r) => new Date(r.starts_at).getTime() === new Date(x.starts_at).getTime())) toUpsert.push(x);
  }
  if (toUpsert.length) {
    const rows = await d.upsert("show_dates", toUpsert.map((x) => ({ ...x, show_id: showId })), "show_id,starts_at");
    for (const r of rows) remember(r);
  }
  const wanted = rec.schedules; // 취소 마감은 예매처별로 따로 둔다(합쳐진 공연도)

  const existing = await d.select("schedules", `select=id,kind,label,show_date_id,starts_at,source,locked,rule_key,vendor_id&show_id=eq.${showId}&vendor_id=eq.${vendor}`);
  const keyOf = (s) => `${s.kind}|${s.kind === "cancel_deadline" ? "" : s.label ?? ""}|${s.show_date_id ?? ""}|${s.rule_key ?? ""}`;
  const byKey = new Map(existing.map((s) => [keyOf(s), s]));
  let inserted = 0, updated = 0, skipped = 0;
  for (const s of wanted) {
    const showDateId = s.for_show_date ? dateIds.get(new Date(s.for_show_date).getTime()) ?? dateIds.get(kstDate(s.for_show_date)) ?? null : null;
    if (s.kind === "cancel_deadline" && !showDateId) { skipped++; continue; }
    const row = { show_id: showId, vendor_id: vendor, kind: s.kind, starts_at: s.starts_at, label: s.label, source: s.source, rule_key: s.rule_key ?? null, show_date_id: showDateId };
    const ex = byKey.get(keyOf(row));
    if (!ex) { await d.insert("schedules", row); inserted++; continue; }
    if (ex.locked || !["collected", "computed"].includes(ex.source)) { skipped++; continue; }
    if (new Date(ex.starts_at).getTime() !== new Date(s.starts_at).getTime() || ex.label !== s.label) { await d.update("schedules", `id=eq.${ex.id}`, { starts_at: s.starts_at, label: s.label }); updated++; }
  }
  await d.upsert("vendor_notices", { ...rec.notice, show_id: showId, detail_fetched_at: now }, "vendor_id,vendor_notice_id");
  return `${mode} show ${showId} (+${inserted} ~${updated} skip ${skipped}) ${rec.notice.parse_status}`;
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
    const decided = d ? await loadDecisions(d) : new Set();
    const defaultRule = await cancelRuleFor(d, null);
    const results = [];
    for (const n of fresh) {
      // 이미 아는 상품이면 그 공연의 덮어쓰기 규칙을 먼저 본다
      let rule = defaultRule, knownShowId = null;
      if (d && n.productId) {
        const known = await d.select("show_links", `select=show_id&vendor_id=eq.${VENDOR}&product_url=eq.${encodeURIComponent(PRODUCT_URL(String(n.productId)))}`);
        if (known.length) { knownShowId = known[0].show_id; rule = await cancelRuleFor(d, knownShowId); }
      }
      const rec = buildRecords(n, rule);
      let match = matchShow(rec, existing);
      if (match.verdict === "candidate" && knownShowId && decided.has(`${knownShowId}|${match.show.id}`)) match = { verdict: "new" }; // admin이 "다른 공연"으로 답한 쌍
      if (match.verdict === "candidate") { rec.notice.parse_status = "needs_review"; rec.notice.parse_error = [rec.notice.parse_error, `합치기 후보: ${match.show.title} (${match.show.id})`].filter(Boolean).join("; "); }
      if (isGenericTitle(rec.show.title)) { // 공연명을 못 얻음: 공연 없이 공지만 needs_review(admin이 제목을 보고 URL 직접 추가로 처리)
        log(`보류 [${n.noticeId}] 제목 일반 단어 "${rec.show.title}" → 공지만 needs_review`);
        if (!DRY) await d.upsert("vendor_notices", { ...rec.notice, parse_status: "needs_review", detail_fetched_at: new Date().toISOString() }, "vendor_id,vendor_notice_id");
        results.push({ ...rec, match: { verdict: "held" } }); continue;
      }
      if (!DRY) { const w = await writeRecords(d, rec, match); log(`저장 [${n.noticeId}] ${rec.show.title} → ${w}`); }
      results.push({ ...rec, match: match.verdict === "new" ? { verdict: "new" } : { verdict: match.verdict, existing: { id: match.show.id, title: match.show.title, venue: match.show.venue, first_date: match.show.first_date }, venueMatch: match.venueMatch, dateMatch: match.dateMatch, timeMatch: match.timeMatch, titleSim: match.sim } });
    }
    if (DRY) console.log(JSON.stringify(results.map(({ notice, warnings, ...r }) => ({ notice: { ...notice, raw: undefined }, ...r })), null, 2));
    // 5) 시간 미정 재확인: 이미 읽은 공지 목록에서 그 상품의 공지를 다시 파싱(추가 요청 없음). 목록에서 내려간 공지는 원문 없음으로 남는다
    if (!DRY) {
      const byProduct = new Map(all.filter((n) => n.productId).map((n) => [String(n.productId), n]));
      await recheckTimeless(d, { vendor: VENDOR, limit: 10, log, fetchRec: async (show, link) => {
        const pid = link.vendor_product_id || (link.product_url.match(/\/product\/(\d+)/) || [])[1];
        const item = byProduct.get(String(pid)); if (!item) return null;
        return buildRecords(item, await cancelRuleFor(d, show.id));
      } });
    }
    if (!DRY) await d.update("collect_runs", `id=eq.${runId}`, { finished_at: new Date().toISOString(), status: "ok", new_notices: results.length });
    log(`완료: 신규 ${results.length}건, needs_review ${results.filter((r) => r.notice.parse_status !== "ok").length}건, 합치기 ${results.filter((r) => r.match.verdict === "merge").length}건, 후보 ${results.filter((r) => r.match.verdict === "candidate").length}건`);
  } catch (e) {
    if (!DRY && runId) await d.update("collect_runs", `id=eq.${runId}`, { finished_at: new Date().toISOString(), status: "error", error: String(e.message).slice(0, 1000) }).catch(() => {});
    throw e;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { log("실패:", e.message); process.exit(1); });
export { fetchListPage, buildRecords, matchShow, loadExistingShows, loadDecisions, writeRecords, cancelRuleFor, recheckTimeless, isGenericTitle, db, PRODUCT_URL, CONCERT_SUB_CATEGORY, VENDOR as TL_VENDOR, clean, cleanTitle, htmlToText, findDates, findTimes, parseTimeLine, kstDate, sleep, UA, DELAY_MS };
