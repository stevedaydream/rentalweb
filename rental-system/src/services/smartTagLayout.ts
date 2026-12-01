export interface LayoutShape {
  id: string
  kind: 'wall' | 'door' | 'furniture' | 'asset'
  label: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  assetId?: string
}

export interface RoomLayout {
  version: number
  width: number
  height: number
  grid: number
  shapes: LayoutShape[]
  background?: string
}

export interface InspectionAssetSnapshot {
  roomId: string
  items: { itemKey: string; assetId: string; name: string; brand: string; model: string }[]
  layout: RoomLayout | null
}

export const shapeNames: Record<LayoutShape['kind'], string> = {
  wall: '牆', door: '門', furniture: '家具', asset: '設備',
}
