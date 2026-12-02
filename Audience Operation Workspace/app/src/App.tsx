import { useEffect, useState } from 'react'
import {
  ArrowLeftRight,
  Box,
  ChevronRight,
  CircleHelp,
  Database,
  FlaskConical,
  LayoutDashboard,
  Layers3,
  LoaderCircle,
  Menu,
  MessageSquareText,
  RefreshCcw,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Toaster } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import Overview from '@/sections/Overview'
import MatchingWorkspace from '@/sections/MatchingWorkspace'
import DataFoundation from '@/sections/DataFoundation'
import ModelAssets from '@/sections/ModelAssets'
import DecisionFeedback from '@/sections/DecisionFeedback'
import type { Decision, MatchIntent, Product, PrototypeData, ViewId } from '@/types'
import './App.css'

const navItems = [
  { id: 'overview' as const, label: '产品总览', description: '边界、路径与演进', icon: LayoutDashboard, group: '产品工具' },
  { id: 'match' as const, label: '匹配工作台', description: '双向人货渠匹配', icon: ArrowLeftRight, group: '产品工具' },
  { id: 'data' as const, label: '数据底座', description: '契约、来源与质量', icon: Database, group: '数据与证据' },
  { id: 'models' as const, label: '模型与规则', description: '版本、门槛与血缘', icon: FlaskConical, group: '数据与证据' },
  { id: 'feedback' as const, label: '决策反馈', description: '采纳、结果与校准', icon: MessageSquareText, group: '数据与证据' },
]

const viewTitles: Record<ViewId, string> = {
  overview: '产品驱动的人群运营',
  match: '抖音货渠匹配',
  data: '产品驱动的数据建设',
  models: '实验与规则资产',
  feedback: '业务验证闭环',
}

export default function App() {
  const [data, setData] = useState<PrototypeData | null>(null)
  const [view, setView] = useState<ViewId>('overview')
  const [matchIntent, setMatchIntent] = useState<MatchIntent | null>(null)
  const [decisions, setDecisions] = useState<Decision[]>([])
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [mobileNav, setMobileNav] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/prototype.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json() as Promise<PrototypeData>
      })
      .then((payload) => {
        let products = payload.products
        try {
          const custom = JSON.parse(window.localStorage.getItem('aow-prototype-products') ?? '[]') as Product[]
          const ids = new Set(payload.products.map((item) => item.id))
          products = [...payload.products, ...custom.filter((item) => !ids.has(item.id))]
        } catch {
          // Ignore invalid local prototype state and keep the bundled dataset.
        }
        setData({ ...payload, products })
        try {
          const saved = window.localStorage.getItem('aow-prototype-decisions')
          setDecisions(saved ? JSON.parse(saved) as Decision[] : payload.decisions)
        } catch {
          setDecisions(payload.decisions)
        }
      })
      .catch(() => setLoadError(true))
  }, [reloadKey])

  const persistDecisions = (items: Decision[]) => {
    setDecisions(items)
    try {
      window.localStorage.setItem('aow-prototype-decisions', JSON.stringify(items))
    } catch {
      // The prototype remains usable when browser storage is unavailable.
    }
  }

  const navigate = (next: ViewId, intent?: MatchIntent) => {
    setMatchIntent(next === 'match' ? intent ?? null : null)
    setView(next)
    setMobileNav(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const addGeneratedProduct = (product: Product) => {
    setData((current) => current ? { ...current, products: [...current.products, product] } : current)
    try {
      const custom = JSON.parse(window.localStorage.getItem('aow-prototype-products') ?? '[]') as Product[]
      window.localStorage.setItem('aow-prototype-products', JSON.stringify([product, ...custom]))
    } catch {
      // The generated product remains available for the current session.
    }
    navigate('match', { direction: 'product-to-account', productId: product.id })
  }

  if (loadError) {
    return <main className="app-state"><Database size={32} /><h1>原型数据加载失败</h1><p>请检查本地数据文件是否完整，然后重试。</p><Button onClick={() => { setLoadError(false); setReloadKey((key) => key + 1) }}><RefreshCcw size={16} />重新加载</Button></main>
  }

  if (!data) {
    return <main className="app-state"><LoaderCircle size={32} className="animate-spin" /><h1>正在准备工作台</h1><p>加载合成画像、数据契约与决策样本…</p></main>
  }

  const pendingCount = decisions.filter((item) => item.status === 'pending').length

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">跳到主内容</a>
      {mobileNav && <button className="nav-backdrop" aria-label="关闭导航" onClick={() => setMobileNav(false)} />}
      <aside className={`app-sidebar ${mobileNav ? 'mobile-open' : ''}`}>
        <div className="brand-block">
          <div className="brand-mark"><Layers3 size={22} /></div>
          <div><strong>Audience</strong><span>Operation Workspace</span></div>
          <button className="mobile-close" aria-label="关闭导航" onClick={() => setMobileNav(false)}><X size={20} /></button>
        </div>
        <div className="local-product"><span className="live-dot" /><div><strong>本地人群运营工作台</strong><small>服饰零售 · 人—货—渠</small></div></div>
        <nav className="main-nav" aria-label="主导航">
          {['产品工具', '数据与证据'].map((group) => (
            <div className="nav-group" key={group}>
              <span className="nav-group-label">{group}</span>
              {navItems.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon
                return (
                  <button key={item.id} className={view === item.id ? 'active' : ''} onClick={() => navigate(item.id)} aria-current={view === item.id ? 'page' : undefined}>
                    <Icon size={18} /><span><strong>{item.label}</strong><small>{item.description}</small></span>
                    {item.id === 'feedback' && pendingCount > 0 ? <b className="nav-count">{pendingCount}</b> : <ChevronRight size={15} />}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <button className="data-health" onClick={() => navigate('data')}>
          <div><span>数据健康度</span><strong>{data.meta.qualityScore}%</strong></div>
          <div className="health-track"><span style={{ width: `${data.meta.qualityScore}%` }} /></div>
          <small>{data.meta.sourceCount} 份画像已登记 · 质量分档生效</small>
        </button>
        <button className="about-button" onClick={() => setAboutOpen(true)}><CircleHelp size={17} />原型说明与边界</button>
        <div className="sidebar-footer"><ShieldCheck size={15} /><span>本地优先 · 合成数据 · 无网络上传</span></div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left"><button className="mobile-menu" aria-label="打开导航" onClick={() => setMobileNav(true)}><Menu size={20} /></button><Box size={16} /><span>{viewTitles[view]}</span><ChevronRight size={14} /><strong>{data.meta.brand} · {data.meta.month}</strong></div>
          <div className="topbar-right"><span className="local-badge"><span className="live-dot" />本地运行</span><span className="topbar-divider" /><span className="snapshot-label">快照 {data.meta.snapshot}</span><div className="user-avatar" title="本地单用户">A</div></div>
        </header>
        <main id="main-content" className="content-area">
          {view === 'overview' && <Overview data={data} decisions={decisions} onNavigate={navigate} />}
          {view === 'match' && <MatchingWorkspace data={data} intent={matchIntent} onAccept={(decision) => persistDecisions([decision, ...decisions])} />}
          {view === 'data' && <DataFoundation data={data} />}
          {view === 'models' && <ModelAssets data={data} onGenerated={addGeneratedProduct} />}
          {view === 'feedback' && <DecisionFeedback decisions={decisions} onUpdate={(updated) => persistDecisions(decisions.map((item) => item.id === updated.id ? updated : item))} />}
        </main>
        <footer className="app-statusbar"><span><span className="live-dot" />原型就绪</span><span>所有评分均为演示结果，不构成真实经营建议</span><span>v0.2 · Product-led data foundation</span></footer>
      </div>

      <Dialog open={aboutOpen} onOpenChange={setAboutOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Audience Operation Workspace · 产品原型</DialogTitle><DialogDescription>先确认产品闭环，再由页面和动作反推数据底层。</DialogDescription></DialogHeader>
          <div className="about-content">
            <div><ArrowLeftRight size={18} /><p><strong>两条产品路径</strong>给账号选品、把品铺账号，共用同一匹配关系。</p></div>
            <div><Database size={18} /><p><strong>质量状态进入产品</strong>完整、降级、代理和暂不支持均影响结果表达，核心缺失拒绝评分。</p></div>
            <div><FlaskConical size={18} /><p><strong>事实与预测分离</strong>新品预测始终带实验标识，不冒充真实成交画像。</p></div>
          </div>
          <div className="dialog-disclaimer">当前为纯前端交互原型：使用合成数据，不连接真实数据源、不训练模型；新增反馈与演示画像仅保存在当前浏览器。</div>
        </DialogContent>
      </Dialog>
      <Toaster position="top-right" richColors closeButton />
    </div>
  )
}
