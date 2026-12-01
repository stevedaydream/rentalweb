/**
 * 入住點交確認單的 PDF 資料組裝（純字串，無 DOM）。
 *
 * 曾有歧異的項目單獨列一區並置頂：這份文件真正的價值不在「哪幾樣東西正常」，
 * 而在「哪幾項雙方談過、怎麼談的、結論是什麼」——退租吵起來時看的就是這一段。
 */
import {
  CONDITION_LABELS, effectiveCondition, contestedItems, composeNote,
  type Inspection, type InspectionEntry,
} from './inspection'
import type { Condition } from './inventory'

export const escapeHtml = (s: unknown): string =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const TAG_CLASS: Record<Condition, string> = { normal: 'ok', minor: 'minor', total: 'total' }

const tag = (c?: Condition): string => {
  if (!c) return '<span class="tag">—</span>'
  return `<span class="tag ${TAG_CLASS[c]}">${CONDITION_LABELS[c]}</span>`
}

const money = (n: number): string => `NT$ ${(Number(n) || 0).toLocaleString('en-US')}`

/**
 * 單價一律標「/件」並在多件時附全損上限。
 * 只印「NT$ 8,000」而數量是 2 時，看的人無從得知這是單件價還是總價。
 */
const priceCell = (e: InspectionEntry): string => {
  const unit = `${money(e.unitPrice)} <span class="sub">/件</span>`
  if ((Number(e.quantity) || 1) <= 1) return unit
  return `${unit}<br><span class="sub">上限 ${money(e.unitPrice * e.quantity)}</span>`
}

/** 明細表列；屋況項不列單價，避免看起來像可以求償 */
export const buildItemRows = (items: InspectionEntry[]): string =>
  items.map(e => {
    const isAsset = e.kind === 'asset'
    const note = [composeNote(e), e.landlordNote].filter(Boolean).map(escapeHtml).join('／')
    return `<tr>
      <td class="ctr">${isAsset ? '物品' : '屋況'}</td>
      <td>${escapeHtml(e.name)}${note ? `<br><span class="sub">${note}</span>` : ''}</td>
      <td class="num">${isAsset ? e.quantity : '—'}</td>
      <td class="num">${isAsset ? priceCell(e) : '—'}</td>
      <td class="ctr">${tag(e.tenantCondition)}</td>
      <td class="ctr">${tag(effectiveCondition(e))}</td>
    </tr>`
  }).join('\n')

/** 協調軌跡；沒有歧異時回空字串，範本該區塊自然消失 */
export const buildContestedSection = (items: InspectionEntry[]): string => {
  const rows = contestedItems(items)
  if (!rows.length) return ''
  const body = rows.map(e => `<tr>
      <td>${escapeHtml(e.name)}</td>
      <td class="ctr">${tag(e.tenantCondition)}</td>
      <td class="ctr">${tag(e.landlordCondition)}</td>
      <td class="ctr">${tag(e.finalCondition)}</td>
      <td>${escapeHtml(e.landlordNote || '')}</td>
    </tr>`).join('\n')
  return `<div class="sec-label">協調紀錄 Negotiated Items</div>
    <table class="items contested">
      <thead>
        <tr>
          <th>項目 ITEM</th>
          <th class="ctr">租客判定</th>
          <th class="ctr">房東主張</th>
          <th class="ctr">雙方共識</th>
          <th>說明 REMARK</th>
        </tr>
      </thead>
      <tbody>${body}</tbody>
    </table>`
}

/** 瑕疵存證：只列有照片的項目 */
export const buildPhotoSection = (items: InspectionEntry[]): string => {
  const withPhotos = items.filter(e => e.photos.length > 0)
  if (!withPhotos.length) return ''
  const blocks = withPhotos.map(e => {
    const imgs = e.photos
      .filter(p => p.thumbUrl)
      .map(p => `<img src="${escapeHtml(p.thumbUrl)}" alt="">`)
      .join('')
    if (!imgs) return ''
    return `<div class="shot">
      <div class="shot-name">${escapeHtml(e.name)}　${tag(effectiveCondition(e))}</div>
      <div class="shot-imgs">${imgs}</div>
    </div>`
  }).filter(Boolean).join('\n')
  if (!blocks) return ''
  return `<div class="sec-label">瑕疵存證 Photo Evidence</div><div class="shots">${blocks}</div>`
}

export function buildSmartTagSection(snapshot: Inspection['smartTagSnapshot']): string {
  if (!snapshot || (!snapshot.items.length && !snapshot.layout)) return ''
  const rows = snapshot.items.map(item =>
    `<li>${escapeHtml([item.name, item.brand, item.model].filter(Boolean).join(' · '))}</li>`).join('')
  const layout = snapshot.layout
  const scaled = (value: number, max: number) => Number.isFinite(value) && max > 0
    ? Math.min(100, Math.max(0, value / max * 100)) : 0
  const figure = layout && layout.width > 0 && layout.height > 0 ? `
    <div style="position:relative;width:100%;height:${Math.min(300, 500 * layout.height / layout.width)}px;border:1px solid #777;overflow:hidden">
      ${layout.shapes.map(shape => `<div style="position:absolute;left:${scaled(shape.x, layout.width)}%;top:${scaled(shape.y, layout.height)}%;
        width:${scaled(shape.width, layout.width)}%;height:${scaled(shape.height, layout.height)}%;
        transform:rotate(${Number.isFinite(shape.rotation) ? shape.rotation : 0}deg);
        border:1px solid #777;background:#f3efe5;overflow:hidden;font-size:9px;text-align:center">${escapeHtml(shape.label)}</div>`).join('')}
    </div><p>配置版本 ${escapeHtml(layout.version)} · ${escapeHtml(layout.width)} × ${escapeHtml(layout.height)} cm</p>` : ''
  return `<div style="break-inside:avoid"><div class="sec-label">設備與配置附件</div>${rows ? `<ul>${rows}</ul>` : ''}${figure}</div>`
}

export interface PdfExtra {
  today: string
  leaseStart?: string
  leaseEnd?: string
  landlordSignature: string
  tenantSignature: string
}

export const buildPdfData = (
  insp: Pick<Inspection, 'id' | 'items' | 'tenantName' | 'roomName' | 'type' | 'smartTagSnapshot'>,
  extra: PdfExtra,
): Record<string, string> => {
  const items = insp.items || []
  const contested = contestedItems(items)
  return {
    inspectionNo: insp.id.slice(-8).toUpperCase(),
    today: extra.today,
    title: insp.type === 'moveout' ? '退租點交確認單' : '入住點交確認單',
    titleEn: insp.type === 'moveout' ? 'Move-out Inspection' : 'Move-in Inspection',
    tenantName: escapeHtml(insp.tenantName || ''),
    room: escapeHtml(insp.roomName || '—'),
    leaseStart: escapeHtml(extra.leaseStart || '—'),
    leaseEnd: escapeHtml(extra.leaseEnd || '—'),
    itemCount: String(items.length),
    contestedCount: String(contested.length),
    itemRows: buildItemRows(items),
    contestedSection: buildContestedSection(items),
    photoSection: buildPhotoSection(items),
    smartTagSection: buildSmartTagSection(insp.smartTagSnapshot),
    landlordSignature: extra.landlordSignature,
    tenantSignature: extra.tenantSignature,
  }
}

/** 列印檔名；同一天同一間房點交兩次也不會撞名 */
export const pdfFileName = (
  insp: Pick<Inspection, 'id' | 'tenantName' | 'type'>, today: string,
): string => {
  const kind = insp.type === 'moveout' ? '退租點交' : '入住點交'
  return `${kind}確認單_${insp.tenantName || '租客'}_${today}_${insp.id.slice(-4).toUpperCase()}`
}
