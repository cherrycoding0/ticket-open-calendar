// 시험용: 멜론 티켓오픈 목록 API에 1회 POST하고 HTTP 상태 코드와 실행 지역만 돌려준다. DB 쓰기 없음.
// 호출 시 x-region: ap-northeast-2 헤더로 서울 실행을 지정한다(지역은 호출마다 지정, 배포 설정 없음).
Deno.serve(async () => {
  const body = new URLSearchParams({ schGcode: "GENRE_CON_ALL", pageIndex: "1", orderType: "0", schText: "" });
  let status = 0, error = null;
  try {
    const r = await fetch("https://ticket.melon.com/csoon/ajax/listTicketOpen.htm", {
      method: "POST",
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
        "accept-language": "ko-KR,ko;q=0.9", referer: "https://ticket.melon.com/csoon/index.htm",
        "content-type": "application/x-www-form-urlencoded; charset=UTF-8", "x-requested-with": "XMLHttpRequest",
      },
      body,
    });
    status = r.status;
    await r.text(); // 본문은 버린다
  } catch (e) { error = String(e); }
  return new Response(JSON.stringify({ melon_status: status, error, region: Deno.env.get("SB_REGION") ?? null }), { headers: { "content-type": "application/json" } });
});
