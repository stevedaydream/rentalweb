const { test } = require('node:test')
const assert = require('node:assert/strict')
const { parseStops } = require('./smarttag-trash.cjs')

test('官方清運資料保留同區有效點位、去重並處理帶引號地址', () => {
  const csv = '\uFEFF行政區,里別,抵達時間,離開時間,地點\r\n' +
    '士林區,天壽里,1630,1640,"西路 48 號, 入口"\r\n' +
    '士林區,天壽里,1630,1640,"西路 48 號, 入口"\r\n' +
    '士林區,天壽里,9960,1640,測試\r\n' +
    '北投區,天壽里,1630,1640,其他'
  assert.deepEqual(parseStops(csv, '士林區', '天壽'), [
    { address: '西路 48 號, 入口', village: '天壽里', start: '16:30', end: '16:40' },
  ])
  assert.throws(() => parseStops('unexpected', '士林區', '天壽'))
})
