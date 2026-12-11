// 체크한 일정을 .ics 파일로 내려받기 (로그인 불필요). 시각은 Asia/Seoul, 날짜만 있는 지점은 종일 일정
window.ICS = (() => {
  const pad = (n) => String(n).padStart(2, "0");
  const esc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const kstParts = (d) => { const z = new Date(d.getTime() + 9 * 3600e3); return `${z.getUTCFullYear()}${pad(z.getUTCMonth() + 1)}${pad(z.getUTCDate())}T${pad(z.getUTCHours())}${pad(z.getUTCMinutes())}00`; };
  const nextDay = (key) => { const d = new Date(key + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
  const VTZ = ["BEGIN:VTIMEZONE", "TZID:Asia/Seoul", "BEGIN:STANDARD", "DTSTART:19881009T030000", "TZOFFSETFROM:+0900", "TZOFFSETTO:+0900", "TZNAME:KST", "END:STANDARD", "END:VTIMEZONE"];

  function summary(it, show) {
    const kind = it.kind === "presale" && it.label ? `선예매·${it.label}` : it.kind === "refund_point" ? `취소표 지점 · ${it.label}` : it.kind === "cancel_deadline" && it.vendorName ? `취소 마감 · ${it.vendorName}` : it.kindLabel;
    return `[${kind}] ${show.title.replace(/^★ /, "")}`;
  }
  // opts.siteUrl: 일정 설명에 넣을 사이트 상세(회차 딥링크) 주소
  function build(items, show, opts = {}) {
    const now = kstParts(new Date());
    const link = show.show_links?.[0]?.product_url || "";
    const siteUrl = opts.siteUrl || "";
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ticket-open-calendar//KR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", ...VTZ];
    for (const it of items) {
      lines.push("BEGIN:VEVENT", `UID:${it.id}@ticket-open-calendar`, `DTSTAMP:${now}Z`, `SUMMARY:${esc(summary(it, show))}`);
      if (it.dateOnly) lines.push(`DTSTART;VALUE=DATE:${it.dateKey.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${nextDay(it.dateKey).replace(/-/g, "")}`);
      else { const hours = it.kind === "show_date" ? 3 : 1; lines.push(`DTSTART;TZID=Asia/Seoul:${kstParts(it.at)}`, `DTEND;TZID=Asia/Seoul:${kstParts(new Date(it.at.getTime() + hours * 3600e3))}`); }
      if (show.venue) lines.push(`LOCATION:${esc(show.venue)}`);
      lines.push(`DESCRIPTION:${esc([it.vendorName ? `예매처: ${it.vendorName}` : "", link, siteUrl ? `사이트 상세: ${siteUrl}` : ""].filter(Boolean).join("\n"))}`, "END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }
  function download(items, show, opts) {
    const blob = new Blob([build(items, show, opts)], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${show.title.replace(/^★ /, "").replace(/[\\/:*?"<>|]+/g, " ").slice(0, 60)}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return { build, download };
})();
