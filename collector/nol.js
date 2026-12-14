// NOL 티켓 티켓오픈 공지 수집기 (콘서트 목록 1페이지 + 신규 공지의 상품 페이지만)
// 사용: node nol.js [--dry-run] [--limit N] [--cache DIR]
//   --dry-run : DB에 쓰지 않고 파싱 결과만 출력 (SUPABASE_* 없어도 됨)
//   --cache   : DIR에 저장된 HTML을 먼저 쓴다 (upcoming.html, p{goods}.html) — 표본 재요청 방지
// 대상: 오픈 예정 목록(?genre=concert)에 있는 공지 전부. 게시일로 거르지 않는다.
//       목록에서 빠진 공연(이미 오픈됨)은 수집하지 않는다 → URL 직접 추가로 넣는다.
// 환경변수(DB 모드): SUPABASE_URL, SUPABASE_SERVICE_KEY (service_role, GitHub Actions secrets에만 둔다)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findTimes, recheckTimeless, isGenericTitle } from "./ticketlink.js"; // 시각 문구 파서·시간 미정 재확인 공용

const LIST_URL = "https://nol.yanolja.com/ticket/display/upcoming";
const LIST_FETCH_URL = LIST_URL + "?genre=concert"; // 서버가 장르 필터를 지원함 (콘서트+팬미팅)
const PRODUCT_URL = (code) => `https://nol.yanolja.com/ticket/products/${code}`;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
const DELAY_MS = 2000; // 요청 사이 간격
const KST = "+09:00";
const VENDOR = "nol";

import { HOLIDAYS } from "./holidays.js";

// DB에 refund_rules가 없을 때(dry-run) 쓰는 기본값. 18차 SQL과 같다: 마감일(관람일 전날)이 평일 17:00, 토·일 11:00
const DEFAULT_CANCEL_RULES = [0, 1, 2, 3, 4, 5, 6].map((w) => ({ rule_key: "cancel_deadline", show_weekday: w, enabled: true, offset_days: -1, time_of_day: w === 0 || w === 1 ? "11:00" : "17:00", page_hint: "전일 17:00" }));
const CANCEL_RULES_QUERY = `select=rule_key,show_weekday,enabled,offset_days,time_of_day,page_hint&vendor_id=eq.nol&show_id=is.null&rule_key=in.(cancel_deadline,cancel_deadline_holiday)`;

// ---------- args ----------
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const DRY = flag("--dry-run");
const LIMIT = Number(opt("--limit", DRY ? 2 : 100));
const CACHE = opt("--cache", null);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.error("[nol]", ...a);

// ---------- fetch ----------
let lastFetch = 0;
async function fetchHtml(url, cacheName) {
  if (CACHE && cacheName) {
    const p = path.join(CACHE, cacheName);
    if (fs.existsSync(p)) return fs.readFileSync(p, "utf8");
  }
  const wait = lastFetch + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastFetch = Date.now();
  const res = await fetch(url, { headers: { "user-agent": UA, "accept-language": "ko-KR,ko;q=0.9" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const html = await res.text();
  if (CACHE && cacheName) fs.writeFileSync(path.join(CACHE, cacheName), html);
  return html;
}

// 찜 수: 상품 페이지가 클라이언트에서 부르는 API. 쿠키 없이 UA만으로 응답한다. 같은 2초 간격.
const PINNED_URL = (code) => `https://nol.yanolja.com/ticket/products/api/pinned-count?goodsCode=${encodeURIComponent(code)}`;
async function fetchPinnedCount(code) {
  const wait = lastFetch + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastFetch = Date.now();
  const res = await fetch(PINNED_URL(code), { headers: { "user-agent": UA, accept: "application/json", "accept-language": "ko-KR,ko;q=0.9" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} pinned-count ${code}`);
  const j = await res.json();
  if (typeof j?.count !== "number") throw new Error(`pinned-count 형식 다름: ${JSON.stringify(j).slice(0, 80)}`);
  return j.count;
}

// 모든 NOL 공연의 찜 수 갱신. 실패해도 수집 전체는 실패시키지 않는다(컬럼 미적용 등).
async function refreshPinnedCounts(d) {
  const links = await d.select("show_links", `select=show_id,vendor_product_id,shows!inner(merged_into_id)&vendor_id=eq.${VENDOR}&shows.merged_into_id=is.null`);
  let ok = 0;
  for (const l of links) {
    if (!l.vendor_product_id) continue;
    try {
      const count = await fetchPinnedCount(l.vendor_product_id);
      await d.update("shows", `id=eq.${l.show_id}`, { pinned_count: count, pinned_count_at: new Date().toISOString() });
      ok++;
    } catch (e) {
      log(`찜 수 실패 [${l.vendor_product_id}] ${e.message}`);
      if (/pinned_count/.test(e.message) && /column|42703|PGRST204/.test(e.message)) { log("shows.pinned_count 컬럼 없음 → 4차 마이그레이션 필요. 찜 수 갱신 중단"); break; }
    }
  }
  log(`찜 수 갱신 ${ok}/${links.length}건`);
}

// ---------- Next.js flight payload ----------
function flightText(html) {
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map((m) => JSON.parse(m[1]));
  return chunks.join("");
}
// text 안에서 `"key":[` 또는 `"key":{` 뒤의 JSON 값 하나를 괄호 짝 맞춰 잘라 파싱
function extractJson(text, key, from = 0) {
  const k = `"${key}":`;
  const s = text.indexOf(k, from);
  if (s < 0) return null;
  let i = s + k.length;
  const open = text[i];
  if (open !== "[" && open !== "{") return null;
  let depth = 0, inStr = false, esc = false;
  for (; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") { depth--; if (depth === 0) break; }
  }
  try { return JSON.parse(text.slice(s + k.length, i + 1)); } catch { return null; }
}

// ---------- 목록 ----------
function parseList(html) {
  const text = flightText(html);
  const notices = extractJson(text, "notices");
  if (!Array.isArray(notices)) throw new Error("목록에서 notices 배열을 찾지 못함 (페이지 구조 변경?)");
  const summary = extractJson(text, "summary") || {};
  return { notices, summary };
}

// ---------- 상품 페이지 ----------
function parseProduct(html) {
  const text = flightText(html);
  const i = text.indexOf('"playStartDate"');
  if (i < 0) throw new Error("상품 페이지에서 playStartDate 없음");
  const pick = (slice, key, all) => {
    const re = new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*"|[^,}]*)`, "g");
    const m = [...slice.matchAll(re)];
    if (!m.length) return null;
    const v = (all ? m[m.length - 1] : m[0])[1];
    try { return JSON.parse(v); } catch { return v; }
  };
  const before = text.slice(0, i + 4000), after = text.slice(i);
  return {
    goodsName: pick(before, "goodsName", true), placeName: pick(before, "placeName", true),
    genreName: pick(before, "genreName", true), subGenreName: pick(before, "subGenreName", true),
    playStartDate: pick(after, "playStartDate"), playEndDate: pick(after, "playEndDate"),
    bookingOpenTime: pick(after, "bookingOpenTime"), bookingEndTime: pick(after, "bookingEndTime"),
    cancelableTimeName: pick(after, "cancelableTimeName"), playTimeInfo: pick(after, "playTimeInfo"),
  };
}

// playTimeInfo 한 줄 → [{date, iso, dateOnly}]. 날짜는 "2027년 1월 22일(금)" / "12월 27일(일)"(연도 없음 → 공연기간 연도) / "5.1(토)".
// 시각은 "7PM(KST)" / "2PM / 6PM" / "19:00" / "오후 7시" / "17시" 여러 개 가능(findTimes). 한 줄에 날짜가 여럿이면 각 날짜 뒤의 시각을 쓴다
function parsePlayTimeLine(line, baseYear) {
  const out = [];
  const re = /(?:(\d{4})\s*[년.]\s*)?(\d{1,2})\s*[월.]\s*(\d{1,2})\s*일?/g;
  const ms = [...line.matchAll(re)].filter((m) => +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31);
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    let year = m[1] ? +m[1] : baseYear;
    if (!year) continue;
    const date = `${year}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
    // 날짜 뒤 ~ 다음 날짜 앞. "19:00 ~ 22:55" 같은 범위는 시작 시각만
    const rest = line.slice(m.index + m[0].length, i + 1 < ms.length ? ms[i + 1].index : undefined).split(/[~∼〜]/)[0];
    const times = [...new Set(findTimes(rest.replace(/\(\s*[월화수목금토일]\s*\)/g, "")))];
    if (!times.length) out.push({ date, iso: `${date}T00:00:00${KST}`, dateOnly: true });
    else for (const t of times) out.push({ date, iso: `${date}T${t}:00${KST}`, dateOnly: false });
  }
  return out;
}

// 회차 목록: playTimeInfo 파싱 → 실패하면 공연기간의 날짜마다 시각 미정 회차
function buildShowDates(p) {
  let lines = (p.playTimeInfo || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  // 예매 마감·입장·취소 안내 줄은 공연 시각이 아니다. 공연 줄이 따로 있으면 그 줄만 쓴다
  const noise = (l) => /예매|마감|입장|취소|오픈|환불/.test(l);
  if (lines.some((l) => /공연/.test(l) && !noise(l))) lines = lines.filter((l) => /공연/.test(l) && !noise(l));
  else lines = lines.filter((l) => !noise(l));
  const baseYear = p.playStartDate ? +p.playStartDate.slice(0, 4) : new Date().getFullYear();
  let parsed = lines.flatMap((l) => parsePlayTimeLine(l, baseYear));
  parsed = parsed.filter((x, i) => parsed.findIndex((y) => y.iso === x.iso) === i); // 같은 시각 중복 제거
  // 연도 없는 날짜가 공연기간 시작보다 앞이면(해 넘김) 다음 해로
  if (p.playStartDate) parsed = parsed.map((x) => (x.date < p.playStartDate && !/\d{4}\s*[년.]/.test(p.playTimeInfo || "") ? { ...x, date: String(+x.date.slice(0, 4) + 1) + x.date.slice(4), iso: String(+x.iso.slice(0, 4) + 1) + x.iso.slice(4) } : x));
  if (parsed.length) return { dates: parsed, source: "playTimeInfo" };
  const out = [];
  if (p.playStartDate && p.playEndDate) {
    for (let d = new Date(p.playStartDate + "T00:00:00Z"); d <= new Date(p.playEndDate + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) {
      const date = d.toISOString().slice(0, 10);
      out.push({ date, iso: `${date}T00:00:00${KST}`, dateOnly: true });
    }
  }
  return { dates: out, source: "playStartDate~playEndDate (시각 미정)" };
}

function addDays(date, n) { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const weekdayOf = (date) => new Date(date + "T00:00:00Z").getUTCDay(); // 0=일
const WD = ["일", "월", "화", "수", "목", "금", "토"];

// 취소 마감: 회차 요일별 규칙(refund_rules, NOL 기본값). 판단 안 되면 null + 사유
// 2026-12-14 확정: 마감일 = 관람일 전날(offset_days). 시각은 공연 요일 행(show_weekday)에서 — 마감일 평일 17:00, 토·일 11:00.
// 마감일이 공휴일이면 cancel_deadline_holiday 행이 켜져 있을 때만 그 시각, 아니면 요일 시각(공휴일 시각 미정). 일요일·공휴일이라고 비우지 않는다
function cancelDeadline(showDate, pageHint, rules) {
  const wd = weekdayOf(showDate.date);
  const base = rules.filter((r) => (r.rule_key ?? "cancel_deadline") === "cancel_deadline");
  const rule = base.find((r) => r.show_weekday === wd) || base.find((r) => r.show_weekday == null);
  if (!rule) return { at: null, why: `취소 마감 규칙 없음 (${WD[wd]}요일 공연)` };
  if (rule.page_hint && pageHint && pageHint.trim() !== rule.page_hint) return { at: null, why: `상품 페이지 취소 마감 문구가 기본값과 다름: "${pageHint}"` };
  if (!rule.enabled || !rule.time_of_day) return { at: null, why: `${WD[wd]}요일 공연 취소 마감 규칙 미확정` };
  const date = addDays(showDate.date, rule.offset_days);
  let time = rule.time_of_day.slice(0, 5);
  const holiday = rules.find((r) => r.rule_key === "cancel_deadline_holiday");
  if (HOLIDAYS.has(date) && holiday?.enabled && holiday.time_of_day) time = holiday.time_of_day.slice(0, 5);
  return { at: `${date}T${time}:00${KST}`, label: `취소 마감 (${WD[weekdayOf(date)]} ${time})` };
}

// ---------- 공지 1건 → 우리 스키마 레코드 ----------
function buildRecords(n, p, cancelRules) {
  const warnings = [];
  const sub = p?.subGenreName || n.goods_sub_genre_name || "";
  const genre = /팬미팅|팬 미팅|FANMEETING|FAN MEETING/i.test(sub + " " + n.title) ? "fanmeeting" : "concert";
  const show = { title: n.title, venue: p?.placeName || n.venue_name || null, genre };
  const link = { vendor_id: VENDOR, vendor_product_id: String(n.goods_code), product_url: PRODUCT_URL(n.goods_code), notice_url: LIST_URL };

  const schedules = [];
  for (const d of n.ticket_dates || []) {
    const name = d.ticket_other_open_name || "";
    if (/글로벌|global/i.test(name)) continue; // 글로벌 예매 페이지 제외
    const at = d.ticket_open_date ? d.ticket_open_date + KST : null;
    if (d.ticket_open_type === 1) schedules.push({ kind: "general", starts_at: at, label: null, source: "collected" });
    else schedules.push({ kind: "presale", starts_at: at, label: name || d.ticket_open_type_name, source: "collected" });
  }
  if (!schedules.some((s) => s.kind === "general")) warnings.push("일반예매 일시 없음");

  let showDates = [];
  if (p) {
    const b = buildShowDates(p);
    showDates = b.dates.map((d) => ({ starts_at: d.iso, date_only: d.dateOnly }));
    if (b.source !== "playTimeInfo") warnings.push(`회차 시각 미정 (${b.source})`);
    for (const d of b.dates) {
      const c = cancelDeadline(d, p.cancelableTimeName, cancelRules);
      if (c.at) schedules.push({ kind: "cancel_deadline", starts_at: c.at, label: c.label, source: "computed", rule_key: "cancel_deadline", for_show_date: d.iso });
      else warnings.push(`회차 ${d.date} 취소 마감 비움: ${c.why}`);
    }
  } else warnings.push("상품 페이지 미수집");

  const general = (n.ticket_dates || []).find((d) => d.ticket_open_type === 1);
  const notice = {
    vendor_id: VENDOR, vendor_notice_id: String(n.id), title: n.title, notice_url: LIST_URL,
    badge: n.open_type_name || null, posted_at: (n.display_start_date || "").slice(0, 10) || null,
    open_at: general?.ticket_open_date ? general.ticket_open_date + KST : null,
    parse_status: warnings.length ? "needs_review" : "ok", parse_error: warnings.join("; ") || null,
    raw: { notice: n, product: p },
  };
  return { notice, show, link, show_dates: showDates, schedules };
}

// ---------- Supabase REST (service 키, RLS 우회) ----------
function db() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_KEY 환경변수 필요");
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

async function writeRecords(d, rec) {
  // 공연: 예매처+상품 URL로 찾기. 있으면 last_collected_at만 갱신(admin이 고친 값 보호), 없으면 생성
  const found = await d.select("show_links", `select=show_id&vendor_id=eq.${VENDOR}&product_url=eq.${encodeURIComponent(rec.link.product_url)}`);
  let showId;
  if (found.length) {
    showId = found[0].show_id;
    await d.update("shows", `id=eq.${showId}`, { last_collected_at: new Date().toISOString() });
  } else {
    const [s] = await d.insert("shows", { ...rec.show, last_collected_at: new Date().toISOString() });
    showId = s.id;
    await d.insert("show_links", { ...rec.link, show_id: showId });
  }
  // 회차: (show_id, starts_at) 기준 upsert. 시각 미정(date_only) 회차는 같은 날짜 행이 이미 있으면(다른 예매처 시각으로 채워진 것 포함) 그 행을 쓴다
  const kstDate = (iso) => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const dateIds = new Map(); // key: epoch ms 또는 KST 날짜
  const current = await d.select("show_dates", `select=id,starts_at,date_only,locked&show_id=eq.${showId}`);
  for (const r of current) { dateIds.set(new Date(r.starts_at).getTime(), r.id); if (!dateIds.has(kstDate(r.starts_at))) dateIds.set(kstDate(r.starts_at), r.id); }
  const lockedDays = new Set(current.filter((r) => r.locked).map((r) => kstDate(r.starts_at))); // admin이 고친 회차(7차 SQL locked)는 덮어쓰지 않는다
  const toUpsert = [];
  for (const x of rec.show_dates) {
    const day = kstDate(x.starts_at);
    if (lockedDays.has(day)) continue;
    if (x.date_only) { if (!dateIds.has(day)) toUpsert.push(x); continue; }
    // 시각이 생긴 날짜에 시간 미정 행이 있으면 새 행을 만들지 않고 그 행을 채운다(재확인·재수집 때 중복 방지)
    const blank = current.find((r) => r.date_only && !r.locked && !r._filled && kstDate(r.starts_at) === day);
    if (blank && !dateIds.has(new Date(x.starts_at).getTime())) {
      await d.update("show_dates", `id=eq.${blank.id}`, { starts_at: x.starts_at, date_only: false, time_source: null });
      blank._filled = true; blank.starts_at = x.starts_at; blank.date_only = false; dateIds.set(new Date(x.starts_at).getTime(), blank.id);
      continue;
    }
    toUpsert.push(x);
  }
  if (toUpsert.length) {
    const rows = await d.upsert("show_dates", toUpsert.map((x) => ({ ...x, show_id: showId })), "show_id,starts_at");
    for (const r of rows) { dateIds.set(new Date(r.starts_at).getTime(), r.id); if (!dateIds.has(kstDate(r.starts_at))) dateIds.set(kstDate(r.starts_at), r.id); }
  }
  // 일정: 이 예매처 행만 대조(다른 예매처의 취소 마감과 섞이지 않게). locked 또는 source가 collected/computed가 아닌 행(=admin 수정)은 건드리지 않음
  const existing = await d.select("schedules", `select=id,kind,label,show_date_id,starts_at,source,locked,rule_key&show_id=eq.${showId}&vendor_id=eq.${VENDOR}`);
  const keyOf = (s) => `${s.kind}|${s.label ?? ""}|${s.show_date_id ?? ""}|${s.rule_key ?? ""}`;
  const byKey = new Map(existing.map((s) => [keyOf(s), s]));
  let inserted = 0, updated = 0, skipped = 0;
  for (const s of rec.schedules) {
    const row = { show_id: showId, vendor_id: VENDOR, kind: s.kind, starts_at: s.starts_at, label: s.label, source: s.source, rule_key: s.rule_key ?? null, show_date_id: s.for_show_date ? dateIds.get(new Date(s.for_show_date).getTime()) ?? dateIds.get(kstDate(s.for_show_date)) ?? null : null };
    const k = s.kind === "cancel_deadline" ? `${s.kind}||${row.show_date_id ?? ""}|${row.rule_key}` : keyOf(row);
    const ex = byKey.get(k) || (s.kind === "cancel_deadline" ? existing.find((e) => e.kind === "cancel_deadline" && e.show_date_id === row.show_date_id) : null);
    if (!ex) { await d.insert("schedules", row); inserted++; continue; }
    if (ex.locked || !["collected", "computed"].includes(ex.source)) { skipped++; continue; }
    if (new Date(ex.starts_at).getTime() !== new Date(s.starts_at).getTime() || ex.label !== s.label) { await d.update("schedules", `id=eq.${ex.id}`, { starts_at: s.starts_at, label: s.label }); updated++; }
  }
  // 공지 원본
  await d.upsert("vendor_notices", { ...rec.notice, show_id: showId, detail_fetched_at: new Date().toISOString() }, "vendor_id,vendor_notice_id");
  return { showId, inserted, updated, skipped };
}

// ---------- main ----------
async function main() {
  log(`dry-run=${DRY} limit=${LIMIT} cache=${CACHE || "-"}`);
  const d = DRY ? null : db();
  let runId = null;
  if (d) { const [r] = await d.insert("collect_runs", { vendor_id: VENDOR }); runId = r.id; }
  try {
    const { notices: all, summary } = await parseList(await fetchHtml(LIST_FETCH_URL, "upcoming_concert.html"));
    if (summary.total_count > all.length) log(`주의: 콘서트 공지 ${summary.total_count}건 중 1페이지 ${all.length}건만 읽음 (추가 페이지는 API 커서 방식)`);
    const targets = all.filter((n) => n.goods_genre_name === "콘서트" && n.display_nol !== false);
    log(`목록 ${all.length}건 중 대상 ${targets.length}건 (콘서트)`);

    // 신규 공지만 상세 조회: vendor_notices에 이미 있는 공지는 제외
    let known = new Set();
    if (d) known = new Set((await d.select("vendor_notices", `select=vendor_notice_id&vendor_id=eq.${VENDOR}`)).map((x) => x.vendor_notice_id));
    const fresh = targets.filter((n) => !known.has(String(n.id))).slice(0, LIMIT);
    log(`신규 ${fresh.length}건 (기존 ${known.size}건 제외)`);

    let cancelRules = DEFAULT_CANCEL_RULES;
    if (d) {
      const rows = await d.select("refund_rules", CANCEL_RULES_QUERY);
      if (rows.length) cancelRules = rows;
    }

    const results = [];
    for (const n of fresh) {
      let product = null, err = null;
      try { product = parseProduct(await fetchHtml(PRODUCT_URL(n.goods_code), `p${n.goods_code}.html`)); }
      catch (e) { err = e.message; }
      const rec = buildRecords(n, product, cancelRules);
      if (err) { rec.notice.parse_status = "needs_review"; rec.notice.parse_error = [rec.notice.parse_error, err].filter(Boolean).join("; "); }
      if (isGenericTitle(rec.show.title)) { // 공연명이 일반 단어: 공연 없이 공지만 needs_review
        rec.notice.parse_status = "needs_review"; rec.notice.parse_error = [rec.notice.parse_error, `제목이 일반 단어("${rec.show.title}") → 공연 저장 안 함`].filter(Boolean).join("; ");
        log(`보류 [${n.id}] 제목 일반 단어 "${rec.show.title}"`);
        if (d) await d.upsert("vendor_notices", { ...rec.notice, detail_fetched_at: new Date().toISOString() }, "vendor_id,vendor_notice_id");
        results.push(rec); continue;
      }
      if (d) { const w = await writeRecords(d, rec); log(`저장 [${n.id}] ${n.title} → show ${w.showId} (+${w.inserted} ~${w.updated} skip ${w.skipped}) ${rec.notice.parse_status}`); }
      if (DRY) { try { rec.pinned_count = await fetchPinnedCount(n.goods_code); } catch (e) { rec.pinned_count_error = e.message; } }
      results.push(rec);
    }
    // 시간 미정 재확인: 공연일이 안 지난 시간 미정 공연의 상품 페이지를 다시 읽는다(최대 10개, 하루 1번, 2초 간격은 fetchHtml이 지킴)
    if (d) await recheckTimeless(d, { vendor: VENDOR, limit: 10, log, fetchRec: async (show, link) => {
      const code = link.vendor_product_id || (link.product_url.match(/products\/(\d+)/) || [])[1];
      const p = parseProduct(await fetchHtml(PRODUCT_URL(code), `p${code}.html`));
      return buildRecords({ id: `recheck-${code}`, title: show.title, goods_code: code, ticket_dates: [] }, p, cancelRules);
    } });
    if (d) await refreshPinnedCounts(d);
    if (DRY) console.log(JSON.stringify(results.map(({ notice, ...r }) => ({ notice: { ...notice, raw: undefined }, ...r })), null, 2));
    if (d) await d.update("collect_runs", `id=eq.${runId}`, { finished_at: new Date().toISOString(), status: "ok", new_notices: results.length });
    log(`완료: 신규 ${results.length}건, needs_review ${results.filter((r) => r.notice.parse_status !== "ok").length}건`);
  } catch (e) {
    if (d && runId) await d.update("collect_runs", `id=eq.${runId}`, { finished_at: new Date().toISOString(), status: "error", error: String(e.message).slice(0, 1000) }).catch(() => {});
    throw e;
  }
}

// 직접 실행일 때만 main. requests.js(URL 직접 추가)가 아래 함수들을 가져다 쓴다
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { log("실패:", e.message); process.exit(1); });
export { fetchHtml, parseProduct, buildRecords, writeRecords, cancelDeadline, db, PRODUCT_URL, LIST_URL, DEFAULT_CANCEL_RULES, CANCEL_RULES_QUERY, VENDOR as NOL_VENDOR };
