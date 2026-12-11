// URL 직접 추가 처리기: 화면(admin)이 url_requests에 넣은 상품 URL을 다음 collect 실행 때 먼저 처리한다.
// 사용: node requests.js [--dry-run --url URL] [--cache DIR]
//   --dry-run --url : DB에 쓰지 않고 한 URL만 파싱·합치기 판정 (SUPABASE_URL + SUPABASE_ANON_KEY면 기존 공연과 대조)
// 규칙: 상품 페이지 1개당 1회 요청(2초 간격, 각 수집기의 fetch가 지킨다). NOL·티켓링크만. 기존 합치기 규칙 그대로, 이미 있는 공연이면 링크만 추가.
//   티켓링크는 상품 페이지 파싱기가 없어 티켓오픈 공지 목록(최대 3페이지)에서 productId를 찾는다 → 이미 오픈돼 목록에서 빠진 상품은 실패로 남긴다.
import * as nol from "./nol.js";
import * as tl from "./ticketlink.js";

const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const ONE_URL = opt("--url", null);
const log = (...a) => console.error("[requests]", ...a);
const KST = "+09:00";

const NOL_RE = /^https?:\/\/(?:www\.)?nol\.yanolja\.com\/ticket\/products\/(\d+)/i;
const TL_RE = /^https?:\/\/(?:www\.)?ticketlink\.co\.kr\/product\/(\d+)/i;

// NOL 상품 페이지(공지 없이) → nol.buildRecords가 받는 공지 모양으로 맞춘다
function nolPseudoNotice(code, p) {
  const open = p.bookingOpenTime;
  let openAt = null;
  if (typeof open === "number") openAt = new Date(open + 9 * 3600e3).toISOString().slice(0, 19);
  else if (typeof open === "string" && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(open)) openAt = open.slice(0, 19).replace(" ", "T");
  return { id: `url-${code}`, title: p.goodsName || `NOL 상품 ${code}`, goods_code: code, goods_sub_genre_name: p.subGenreName, venue_name: p.placeName, open_type_name: "URL 직접 추가", display_start_date: null,
    ticket_dates: openAt ? [{ ticket_open_type: 1, ticket_open_date: openAt, ticket_open_type_name: "일반예매" }] : [] };
}

// 한 건 처리 → { status, result, show_id }
async function processOne(d, url, existing, decided) {
  let m;
  if ((m = url.match(NOL_RE))) {
    const code = m[1];
    let cancelRules = nol.DEFAULT_CANCEL_RULES;
    if (d) { const rows = await d.select("refund_rules", `select=show_weekday,enabled,offset_days,time_of_day,page_hint&vendor_id=eq.nol&show_id=is.null&rule_key=eq.cancel_deadline`); if (rows.length) cancelRules = rows; }
    const product = nol.parseProduct(await nol.fetchHtml(nol.PRODUCT_URL(code), `p${code}.html`)); // 1회 요청
    const rec = nol.buildRecords(nolPseudoNotice(code, product), product, cancelRules);
    rec.notice.notice_url = nol.PRODUCT_URL(code); rec.link.notice_url = null;
    const match = tl.matchShow(rec0(rec), existing, nol.NOL_VENDOR);
    if (match.verdict === "candidate") { rec.notice.parse_status = "needs_review"; rec.notice.parse_error = [rec.notice.parse_error, `합치기 후보: ${match.show.title} (${match.show.id})`].filter(Boolean).join("; "); }
    if (DRY) return { status: "dry", result: `NOL ${rec.show.title} / 회차 ${rec.show_dates.length} / 일정 ${rec.schedules.length} / 판정 ${match.verdict}${match.show ? " → " + match.show.title : ""} / ${rec.notice.parse_error || "ok"}` };
    // 이미 있는 공연(merge)이면 링크만 추가하고 nol.writeRecords가 product_url로 찾아 회차·일정을 채운다
    if (match.verdict === "merge") {
      const has = await d.select("show_links", `select=id&vendor_id=eq.nol&product_url=eq.${encodeURIComponent(rec.link.product_url)}`);
      if (!has.length) await d.insert("show_links", { ...rec.link, show_id: match.show.id });
    }
    const w = await nol.writeRecords(d, rec);
    return { status: "done", show_id: w.showId, result: `NOL ${rec.show.title} → ${match.verdict === "merge" ? "기존 공연에 링크 추가" : match.verdict === "candidate" ? "새 공연(합치기 후보 있음)" : "새 공연"} (+${w.inserted} ~${w.updated})${rec.notice.parse_error ? " / " + rec.notice.parse_error : ""}` };
  }
  if ((m = url.match(TL_RE))) {
    const productId = m[1];
    let found = null;
    for (let page = 1; page <= 3 && !found; page++) {
      const json = await tl.fetchListPage(page); // 목록 1페이지 = 1회 요청(2초 간격)
      if (!json) break;
      const r = json.result || {};
      found = (r.result || []).find((n) => String(n.productId) === productId) || null;
      if (page >= (r.paging?.pageCount ?? 1)) break;
    }
    if (!found) return { status: "failed", result: "티켓링크 티켓오픈 공지 목록(최대 3페이지)에 이 상품이 없습니다. 이미 오픈돼 공지가 내려간 상품은 수집할 수 없어 상세에서 직접 입력해야 합니다." };
    const known = d ? await d.select("show_links", `select=show_id&vendor_id=eq.ticketlink&product_url=eq.${encodeURIComponent(tl.PRODUCT_URL(productId))}`) : [];
    const rule = await tl.cancelRuleFor(d, known[0]?.show_id || null);
    const rec = tl.buildRecords(found, rule);
    let match = tl.matchShow(rec, existing);
    if (match.verdict === "candidate" && known[0] && decided.has(`${known[0].show_id}|${match.show.id}`)) match = { verdict: "new" };
    if (match.verdict === "candidate") { rec.notice.parse_status = "needs_review"; rec.notice.parse_error = [rec.notice.parse_error, `합치기 후보: ${match.show.title} (${match.show.id})`].filter(Boolean).join("; "); }
    if (DRY) return { status: "dry", result: `티켓링크 ${rec.show.title} / 회차 ${rec.show_dates.length} / 일정 ${rec.schedules.length} / 판정 ${match.verdict}${match.show ? " → " + match.show.title : ""} / ${rec.notice.parse_error || "ok"}` };
    const w = await tl.writeRecords(d, rec, match);
    const showId = (w.match(/show ([0-9a-f-]{36})/) || [])[1] || null;
    return { status: "done", show_id: showId, result: `티켓링크 ${rec.show.title} → ${w}` };
  }
  return { status: "unsupported", result: "지원 안 함: NOL·티켓링크 상품 URL만 처리합니다" };
}
// nol 레코드에 티켓링크 matchShow가 보는 first_date/first_at을 붙인다
function rec0(rec) {
  const dates = rec.show_dates.slice().sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  const f = dates[0];
  return { ...rec, first_date: f ? new Date(new Date(f.starts_at).getTime() + 9 * 3600e3).toISOString().slice(0, 10) : null, first_at: f && !f.date_only ? f.starts_at : null };
}

async function main() {
  const d = DRY ? tl.db(true) : tl.db(false);
  if (!DRY && !d) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_KEY 환경변수 필요");
  const existing = d ? await tl.loadExistingShows(d) : [];
  const decided = d && !DRY ? await tl.loadDecisions(d) : new Set();
  if (DRY) {
    if (!ONE_URL) throw new Error("--dry-run에는 --url URL 필요");
    log(JSON.stringify(await processOne(d, ONE_URL, existing, decided)));
    return;
  }
  const pending = await d.select("url_requests", "select=id,url,vendor_id&status=eq.pending&vendor_id=neq.melon&order=created_at.asc&limit=20"); // 멜론 요청은 개인 PC의 melon.js가 처리
  log(`대기 URL ${pending.length}건`);
  let fails = 0;
  for (const r of pending) {
    let out;
    try { out = await processOne(d, r.url, existing, decided); }
    catch (e) { out = { status: "failed", result: `처리 실패: ${String(e.message).slice(0, 300)}` }; }
    if (out.status === "failed") fails++;
    await d.update("url_requests", `id=eq.${r.id}`, { status: out.status, result: out.result, show_id: out.show_id || null, processed_at: new Date().toISOString() });
    log(`[${out.status}] ${r.url} — ${out.result}`);
    if (out.status === "done") existing.splice(0, existing.length, ...(await tl.loadExistingShows(d))); // 다음 URL의 합치기 판정에 반영
  }
  log(`완료: ${pending.length}건 처리, 실패 ${fails}건`);
}
main().catch((e) => { log("실패:", e.message); process.exit(1); });
