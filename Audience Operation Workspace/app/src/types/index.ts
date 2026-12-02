export type ViewId = 'overview' | 'match' | 'data' | 'models' | 'feedback'
export type Direction = 'account-to-product' | 'product-to-account'
export type SourceType = 'observed' | 'predicted' | 'proxy'
export type QualityStatus = 'full' | 'degraded' | 'proxy' | 'unsupported'
export type DecisionType = 'accepted' | 'adjusted' | 'rejected' | 'deferred'

export interface MatchIntent {
  direction: Direction
  productId?: string
}

export interface Account {
  id: string
  name: string
  shortName: string
  type: string
  female: number
  mainAge: string
  highSpend: number
  segments: string[]
  note: string
  health: string
  quality?: QualityStatus
  coverage?: number
  qualityNote?: string
}

export interface Product {
  id: string
  code: string
  name: string
  category: string
  price: number
  source: SourceType
  role: string
  color: string
  confidence: number | null
  portrait: string
  strengths: string[]
  risk: string
  advice: string
  scores: Record<string, number>
  quality?: QualityStatus
  coverage?: number
  qualityNote?: string
  monthlySales?: number
  highSalesLowMatchFor?: string[]
}

export interface Contract {
  id: string
  name: string
  domain: string
  owner: string
  fields: number
  quality: string
  coverage: number
  description: string
}

export interface DataSource {
  name: string
  format: string
  status: string
  quality: number
}

export interface ModelAsset {
  name: string
  version: string
  stage: string
  metric: string
  baseline: string
  status: string
  description: string
}

export interface Decision {
  id: string
  title: string
  date: string
  action: string
  status: 'pending' | 'done'
  result: string
  match: string
  decision?: DecisionType
  note?: string
  scoreValue?: number
  direction?: Direction
  source?: SourceType
}

export interface PrototypeData {
  meta: {
    brand: string
    month: string
    sourceCount: number
    qualityScore: number
    snapshot: string
  }
  accounts: Account[]
  products: Product[]
  contracts: Contract[]
  sources: DataSource[]
  models: ModelAsset[]
  decisions: Decision[]
}
