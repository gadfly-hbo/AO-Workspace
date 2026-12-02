import { ArrowRight, Beaker, Check, Database, MessageSquareText, Radio, ShieldAlert, Shirt, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PanelHeader } from '@/components/prototype/Primitives'
import type { Decision, Direction, MatchIntent, PrototypeData, ViewId } from '@/types'

interface Props {
  data: PrototypeData
  decisions: Decision[]
  onNavigate: (view: ViewId, intent?: MatchIntent) => void
}

const roadmap = [
  { stage: '01', title: '事实画像闭环', text: '先打通单品牌、抖音、月度切片，让双向推荐有证据、可回放。', active: true },
  { stage: '02', title: '反馈与校准', text: '沉淀采纳、拒绝、调整与经营结果，区分评分合理和业务有效。', active: false },
  { stage: '03', title: '新品预测实验', text: '仅使用客观商品属性，和朴素基线做跨期对照，未过门不晋级。', active: false },
  { stage: '04', title: '上市后验真', text: '真实画像回流，核对预测与匹配结果，再决定重训或保留实验。', active: false },
]

export default function Overview({ data, decisions, onNavigate }: Props) {
  const unsupported = data.products.filter((item) => item.quality === 'unsupported').length
  const openMatch = (direction: Direction) => onNavigate('match', { direction })

  return (
    <div className="workspace-view">
      <div className="page-heading">
        <div>
          <div className="heading-line"><h1>产品总览</h1><span className="prototype-chip">两条路径 · 一个匹配内核</span></div>
          <p>先定义可信的业务动作，再让数据契约、质量规则和模型资产围绕动作生长。</p>
        </div>
        <Button onClick={() => openMatch('account-to-product')}>进入匹配工作台<ArrowRight size={16} /></Button>
      </div>

      <section className="overview-northstar">
        <span>PRODUCT NORTH STAR</span>
        <h2>用统一的人群画像语言连接“货”与“渠”，让每一次推荐都有证据、动作和反馈。</h2>
        <p>首版成功不以表数量或模型数量衡量，而以推荐是否可信、人工动作是否可追踪、错误是否能够被拒绝衡量。</p>
        <div className="overview-scope">
          <span><Check size={13} />单品牌 · {data.meta.brand}</span>
          <span><Check size={13} />抖音平台 · 月度切片</span>
          <span><Check size={13} />本地单用户 · 人工确认</span>
          <span className="out"><X size={13} />不做自动投放</span>
          <span className="out"><X size={13} />不做销量承诺</span>
        </div>
      </section>

      <section className="metric-strip" aria-label="产品总览指标">
        <div><span>渠道账号</span><strong>{data.accounts.length}</strong><small>直播与商品卡统一身份</small></div>
        <div><span>候选商品</span><strong>{data.products.length}</strong><small>事实、预测与代理画像</small></div>
        <div><span>拒绝伪精确评分</span><strong>{unsupported}</strong><small>核心缺失时明确拒评</small></div>
        <div><span>人工决策反馈</span><strong>{decisions.length}</strong><small>采纳、拒绝与结果回收</small></div>
      </section>

      <section className="overview-architecture">
        <PanelHeader title="双入口 × 双向匹配 × 人工闭环" description="点击节点进入对应产品路径；两个画像入口不会各自复制一套评分口径。" />
        <div className="overview-flow">
          <div className="overview-node-stack">
            <button onClick={() => openMatch('account-to-product')}>
              <span className="overview-node-icon"><Radio size={19} /></span>
              <span><strong>事实画像入口</strong><small>已上市商品 · 真实成交画像 · 质量分档</small></span>
              <ArrowRight size={16} />
            </button>
            <button onClick={() => onNavigate('models')}>
              <span className="overview-node-icon experimental"><Beaker size={19} /></span>
              <span><strong>ModelEvol 预测入口</strong><small>客观属性输入 · 实验画像 · 上市后验真</small></span>
              <ArrowRight size={16} />
            </button>
          </div>
          <ArrowRight className="overview-flow-arrow" size={20} />
          <div className="overview-kernel">
            <span>共享匹配与建议内核</span>
            <button onClick={() => openMatch('account-to-product')}><Shirt size={18} /><span><strong>给账号选品</strong><small>Top-N 候选、错配预警与货品调整</small></span><ArrowRight size={15} /></button>
            <button onClick={() => openMatch('product-to-account')}><Radio size={18} /><span><strong>把品铺账号</strong><small>适配载体、客单承接与不推荐理由</small></span><ArrowRight size={15} /></button>
          </div>
          <ArrowRight className="overview-flow-arrow" size={20} />
          <div className="overview-node-stack">
            <button onClick={() => onNavigate('feedback')}>
              <span className="overview-node-icon"><MessageSquareText size={19} /></span>
              <span><strong>人工决策与反馈</strong><small>采纳、调整、拒绝、暂缓与结果回收</small></span>
              <ArrowRight size={16} />
            </button>
            <button onClick={() => onNavigate('data')}>
              <span className="overview-node-icon"><Database size={19} /></span>
              <span><strong>公共数据控制面</strong><small>契约、来源、质量、血缘与版本</small></span>
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </section>

      <section className="overview-roadmap">
        <PanelHeader title="从产品闭环生长数据资产" description="事实画像先形成可信闭环，再用回流数据支撑预测模型演进。" action={<span className="candidate-count"><ShieldAlert size={13} />全程人工授权</span>} />
        <div className="roadmap-list">
          {roadmap.map((item) => <div key={item.stage} className={item.active ? 'active' : ''}><span>{item.stage}</span><strong>{item.title}</strong><p>{item.text}</p></div>)}
        </div>
      </section>
    </div>
  )
}
