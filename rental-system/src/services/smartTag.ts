import { httpsCallable } from 'firebase/functions'
import { functions } from '../firebase/config'

export interface Guide {
  transport: string
  shops: string
  medical: string
  trash: string
  source: string
  checkedOn: string
  published: boolean
  revision?: number
}

export interface Wifi {
  ssid: string
  password: string
}

export interface AssetFields {
  name: string
  category: string
  brand: string
  model: string
  serial: string
  purchaseDate: string
  warrantyEnd: string
  cost: number | null
  manual: string
  photo?: string
}

export interface Asset extends AssetFields {
  id: string
  status: 'active' | 'archived'
  version: number
  roomId: string
}

export interface Management {
  name: string
  tagStatus: 'active' | 'pending' | 'revoked' | null
  publicGuide: Guide | null
  privateGuide: (Wifi & { shareWifi: boolean }) | null
  assets: Asset[]
  asset: Asset | null
  history: { action: string; at: string; fromRoomId: string | null; roomId: string }[]
}

export interface Resolution {
  kind: 'room' | 'asset' | 'location' | 'stock' | 'meter' | 'common'
  layoutRoomId?: string
  instructions?: string
  targetId?: string
  access: 'visitor' | 'tenant' | 'landlord'
  name?: string
  guide?: Guide | null
  wifi?: Wifi | null
  lease?: { start: string; end: string; remainingDays: number } | null
  equipment?: Pick<AssetFields, 'name' | 'category' | 'manual'>[]
  roomId?: string
  occupantName?: string | null
  assetId?: string
  category?: string
  brand?: string
  model?: string
  manual?: string
}

const callable = httpsCallable<Record<string, unknown>, unknown>(functions, 'smartTag')
export async function smartTag<T>(action: string, fields: Record<string, unknown> = {}): Promise<T> {
  const present = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
  return (await callable({ ...present, action })).data as T
}
