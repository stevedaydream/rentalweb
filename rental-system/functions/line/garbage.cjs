const PROVIDER = 'https://mcp.garbage.yukai.dev';
const SCHEDULE = 'https://hwms.moenv.gov.tw/dispPageBox/route/routeCP.aspx?ddsPageID=ROUTE';
const LOCAL_SERVICES = 'https://hwms.moenv.gov.tw/dispPageBox/route/routeCP.aspx?ddsPageID=ROUTELINK';
const LIVE_CITIES = { 新北市: 'new-taipei', 臺中市: 'taichung' };
const WEEKDAYS = '一二三四五六日';

const menuAction = { type: 'message', label: '主選單', text: '選單' };
const locationAction = { type: 'location', label: '分享目前位置' };
const officialAction = (label, uri) => ({ type: 'uri', label, uri: `${uri}&openExternalBrowser=1` });
const mapAction = (label, lat, lng) => ({
  type: 'uri', label, uri: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}&openExternalBrowser=1`,
});

function reply(text, actions = []) {
  return {
    type: 'text', text,
    quickReply: { items: [locationAction, ...actions, menuAction].map(action => ({ type: 'action', action })) },
  };
}

async function readJson(url, fetchImpl, options) {
  const response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(4500) });
  if (!response.ok) throw new Error(`Garbage data HTTP ${response.status}`);
  if (!response.headers.get('content-type')?.includes('text/event-stream')) return response.json();
  const body = await response.text();
  const event = body.split(/\r?\n/).find(line => line.startsWith('data:') && line.includes('"id":1'));
  return JSON.parse(event?.slice(5) || 'null');
}

async function nearbyPoints(lat, lng, fetchImpl) {
  const payload = await readJson(`${PROVIDER}/mcp`, fetchImpl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: {
      name: 'find_nearby_points', arguments: { lat, lng, radiusMeters: 800, limit: 3 },
    } }),
  });
  const points = payload?.result?.structuredContent?.points;
  if (payload?.result?.isError || !Array.isArray(points)) throw new Error('Invalid garbage schedule response');
  return points;
}

async function garbageReply(message, fetchImpl = fetch, now = Date.now()) {
  const official = [officialAction('全國清運班表', SCHEDULE), officialAction('各縣市查詢服務', LOCAL_SERVICES)];
  if (message.type === 'text') {
    if (!['垃圾車', '垃圾車時間', '垃圾車時間表', '垃圾車即時位置'].includes(message.text.trim())) return null;
    return reply('垃圾車查詢\n請點「分享目前位置」，查詢附近道路或鄰里的清運點、表定時間與車輛動態。\n查詢會將約百公尺精度的座標提供給第三方垃圾車地圖服務，不會存入租屋系統。', official);
  }

  const { latitude, longitude } = message;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < 21 || latitude > 26 || longitude < 118 || longitude > 123) {
    return reply('請分享台灣境內的有效位置。', official);
  }

  let points;
  try {
    points = await nearbyPoints(Number(latitude.toFixed(3)), Number(longitude.toFixed(3)), fetchImpl);
  } catch {
    return reply('目前無法取得附近清運班表。請稍後重試，或開啟官方查詢。', official);
  }
  if (!points.length) return reply('附近 800 公尺查無清運點，或此地區尚未納入定位查詢。請到官方網站依縣市、行政區與清運點名稱查詢。', official);

  const cities = [...new Set(points.map(point => LIVE_CITIES[point.city]).filter(Boolean))];
  const feeds = await Promise.allSettled(cities.map(city => readJson(`${PROVIDER}/live/${city}`, fetchImpl)));
  const locations = new Map();
  const actions = [];
  const lines = points.map((point, i) => {
    const days = point.schedule?.garbage?.map(day => WEEKDAYS[day - 1]).filter(Boolean).join('、');
    const city = LIVE_CITIES[point.city];
    const feed = feeds[cities.indexOf(city)]?.value;
    const trucks = Array.isArray(feed?.trucks) ? feed.trucks : [];
    const truck = trucks.filter(item => item.key === point.vehicleKey && Number.isFinite(item.lat) && Number.isFinite(item.lng) &&
      now - Date.parse(item.time) < 600_000 && now - Date.parse(item.time) >= -60_000)
      .sort((a, b) => Date.parse(b.time) - Date.parse(a.time))[0];
    if (truck && !locations.has(truck.car)) {
      locations.set(truck.car, i + 1);
      actions.push(mapAction(`車輛 ${i + 1} 位置`, truck.lat, truck.lng));
    }
    const live = truck
      ? `GPS ${truck.car}｜${truck.location || '見車輛位置地圖'}｜${new Date(truck.time).toLocaleTimeString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false })}`
      : city && point.vehicleKey && Array.isArray(feed?.trucks) ? '這條路線目前無近期 GPS 回報' : '此路線的即時位置暫無資料，請查看各縣市查詢服務';
    return `${i + 1}. ${point.city}${point.district}${point.village} ${point.location}\n約 ${point.distanceMeters} 公尺｜${point.route}\n表定 ${point.arrivalTime || '未公布'}${days ? `｜週${days}` : '｜收運日請查官方班表'}\n${live}`;
  });
  return reply(`附近垃圾車清運點\n\n${lines.join('\n\n')}\n\n資料來源：台灣垃圾車地圖彙整政府開放資料。`, [...actions, ...official]);
}

module.exports = { garbageReply };
