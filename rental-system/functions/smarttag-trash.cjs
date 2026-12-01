const { HttpsError } = require('firebase-functions/v2/https')

const SOURCE = 'https://data.taipei/dataset/detail?id=6bb3304b-4f46-4bb0-8cd1-60c66dcd1cae'
const DOWNLOAD = 'https://data.taipei/api/frontstage/tpeod/dataset/resource.download?rid=a6e90031-7ec4-4089-afb5-361a4efe7202'
const DISTRICTS = ['松山區', '信義區', '大安區', '中山區', '中正區', '大同區', '萬華區', '文山區', '南港區', '內湖區', '士林區', '北投區']
const column = line => (line.match(/(?:^|,)(?:"(?:[^"]|"")*"|[^,]*)/g) || [])
  .map(value => value.replace(/^,/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim())
const time = value => /^(?:[01]\d|2[0-3])[0-5]\d$/.test(value) ? value.slice(0, 2) + ':' + value.slice(2) : ''

function parseStops(raw, district, keyword) {
  const [header, ...lines] = raw.replace(/^\uFEFF/, '').split(/\r?\n/)
  const columns = column(header)
  const indexes = ['行政區', '里別', '抵達時間', '離開時間', '地點'].map(name => columns.indexOf(name))
  if (indexes.includes(-1)) throw new Error('官方資料欄位已變更')
  const result = []
  const seen = new Set()
  for (const line of lines) {
    const fields = column(line)
    const [area, village, start, end, address] = indexes.map(index => fields[index] || '')
    if (area !== district || !(village.includes(keyword) || address.includes(keyword))) continue
    if (!address || !time(start) || !time(end)) continue
    const key = [address, start, end].join('/')
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ address, village, start: time(start), end: time(end) })
    if (result.length === 20) break
  }
  return result
}

let cached
let loading
async function download() {
  const response = await fetch(DOWNLOAD, { redirect: 'error', signal: AbortSignal.timeout(9000) })
  if (!response.ok || !response.body) throw new Error('官方來源暫時無法取得')
  const reader = response.body.getReader()
  const chunks = []
  let length = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.length
      if (length > 2000000) throw new Error('官方資料超過大小限制')
      chunks.push(value)
    }
  } finally {
    await reader.cancel()
  }
  const csv = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
  cached = { csv, expires: Date.now() + 30 * 60000 }
  return csv
}

async function findTrashStops(district, keyword, today) {
  if (!DISTRICTS.includes(district) || typeof keyword !== 'string' || keyword.trim().length < 2 || keyword.trim().length > 60) {
    throw new HttpsError('invalid-argument', '請選行政區並輸入至少兩字的里別或地點')
  }
  try {
    if (!cached || Date.now() >= cached.expires) {
      loading ??= download().finally(() => { loading = undefined })
      await loading
    }
    return { stops: parseStops(cached.csv, district, keyword.trim()), source: SOURCE, checkedOn: today }
  } catch {
    throw new HttpsError('unavailable', '暫時無法取得臺北市官方清運資料')
  }
}

module.exports = { findTrashStops, parseStops }
