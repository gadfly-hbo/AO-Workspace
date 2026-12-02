import { useMemo, useState } from 'react'
import {
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  Box,
  Check,
  ChevronRight,
  CircleAlert,
  Database,
  Download,
  FileSearch,
  Radio,
  ShieldAlert,
  Shirt,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { DimensionBar, GradeBadge, PanelHeader, QualityPill, ScoreRing, SourceBadge } from '@/components/prototype/Primitives'
import type { Account, Decision, DecisionType, Direction, MatchIntent, Product, PrototypeData, QualityStatus, SourceType } from '@/types'

interface Props {
  data: PrototypeData
  intent?: MatchIntent | null
  onAccept: (decision: Decision) => void
}

type SourceFilter = 'all' | SourceType

const qualityLabels: Record<QualityStatus, string> = {
  full: '完整支持',
  degraded: '降级支持',
  proxy: '代理支持',
  unsupported: '暂不支持',
}

const decisionLabels: Record<DecisionType, string> = {
  accepted: '采纳推荐',
  adjusted: '采纳调整建议',
  rejected: '拒绝推荐',
  deferred: '暂缓观察',
}

function getProductQuality(product: Product): QualityStatus {
  return product.quality ?? (product.source === 'predicted' ? 'degraded' : product.source === 'proxy' ? 'proxy' : 'full')
}

function getAccountQuality(account: Account): QualityStatus {
  return account.quality ?? (account.health === '降级支持' ? 'degraded' : account.health === '代理支持' ? 'proxy' : account.health === '暂不支持' ? 'unsupported' : 'full')
}

function getDimensions(score: number, source: SourceType) {
  return {
    p: Math.min(99, score + 2.4),
    l: Math.max(25, score - (source === 'predicted' ? 8 : 2.8)),
    s: Math.max(25, score - 6.5),
  }
}

export default function MatchingWorkspace({ data, intent, onAccept }: Props) {
  const [direction, setDirection] = useState<Direction>(intent?.direction ?? 'account-to-product')
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all')
  const [accountId, setAccountId] = useState(data.accounts[0].id)
  const [productId, setProductId] = useState(intent?.productId ?? data.products[0].id)
  const [month, setMonth] = useState(data.meta.month)
  const [scenario, setScenario] = useState('品牌自播 · 日常场')
  const [evidenceOpen, setEvidenceOpen] = useState(false)
  const [decisionOpen, setDecisionOpen] = useState(false)
  const [decisionType, setDecisionType] = useState<DecisionType>('accepted')
  const [decisionAction, setDecisionAction] = useState('')
  const [decisionNote, setDecisionNote] = useState('')
  const [decisionError, setDecisionError] = useState('')

  const account = data.accounts.find((item) => item.id === accountId) ?? data.accounts[0]
  const visibleProducts = useMemo(
    () => data.products.filter((item) => sourceFilter === 'all' || item.source === sourceFilter),
    [data.products, sourceFilter],
  )
  const product = visibleProducts.find((item) => item.id === productId) ?? visibleProducts[0] ?? data.products[0]
  const quality = getProductQuality(product)
  const supported = quality !== 'unsupported' && getAccountQuality(account) !== 'unsupported'
  const activeScore = product.scores[account.id] ?? 0
  const dimensions = getDimensions(activeScore, product.source)
  const productCoverage = product.coverage ?? (product.source === 'predicted' ? 83 : 100)
  const accountCoverage = account.coverage ?? (getAccountQuality(account) === 'degraded' ? 82 : 100)
  const coverage = Math.min(productCoverage, accountCoverage)
  const highSalesLowMatch = supported && Boolean(product.highSalesLowMatchFor?.includes(account.id))

  const rankedProducts = useMemo(
    () => [...visibleProducts].sort((a, b) => {
      const unsupportedDelta = Number(getProductQuality(a) === 'unsupported') - Number(getProductQuality(b) === 'unsupported')
      return unsupportedDelta || b.scores[account.id] - a.scores[account.id]
    }),
    [visibleProducts, account.id],
  )
  const rankedAccounts = useMemo(
    () => [...data.accounts].sort((a, b) => product.scores[b.id] - product.scores[a.id]),
    [data.accounts, product],
  )

  const selectDirection = (next: Direction) => {
    setDirection(next)
    if (next === 'account-to-product') {
      const firstSupported = rankedProducts.find((item) => getProductQuality(item) !== 'unsupported')
      if (firstSupported) setProductId(firstSupported.id)
    }
  }

  const openDecision = () => {
    setDecisionType(supported ? 'accepted' : 'deferred')
    setDecisionAction(supported ? product.advice : '补充核心成交画像与有效样本后，再进入匹配评估。')
    setDecisionNote('')
    setDecisionError('')
    setDecisionOpen(true)
  }

  const submitDecision = () => {
    if (decisionAction.trim().length < 4) {
      setDecisionError('请填写具体、可执行的业务动作。')
      return
    }
    if ((decisionType === 'rejected' || decisionType === 'deferred') && decisionNote.trim().length < 4) {
      setDecisionError('拒绝或暂缓时，请至少填写 4 个字的原因，便于后续校准。')
      return
    }
    onAccept({
      id: `d-${Date.now()}`,
      title: direction === 'account-to-product' ? `${account.shortName} · ${product.name}` : `${product.name} · ${account.shortName}`,
      date: new Date().toISOString().slice(0, 10),
      action: decisionAction.trim(),
      status: 'pending',
      result: '',
      match: supported ? `${activeScore.toFixed(1)} · ${activeScore >= 80 ? 'A' : activeScore >= 60 ? 'B' : 'C'} 级` : '暂不支持 · 拒评',
      decision: decisionType,
      note: decisionNote.trim(),
      scoreValue: supported ? activeScore : undefined,
      direction,
      source: product.source,
    })
    setDecisionOpen(false)
    toast.success(`${decisionLabels[decisionType]}已写入决策反馈`, { description: '后续可记录实际结果，用于匹配校准。' })
  }

  const exportCandidates = () => {
    const rows = direction === 'account-to-product'
      ? rankedProducts.map((item) => [account.name, item.code, item.name, item.source, qualityLabels[getProductQuality(item)], getProductQuality(item) === 'unsupported' ? '暂不支持' : item.scores[account.id].toFixed(1)])
      : rankedAccounts.map((item) => [product.name, item.name, product.source, qualityLabels[quality], supported ? product.scores[item.id].toFixed(1) : '暂不支持'])
    const header = direction === 'account-to-product' ? ['账号', '款号', '商品', '画像来源', '质量状态', '匹配分'] : ['商品', '账号', '画像来源', '质量状态', '匹配分']
    const csv = '\uFEFF' + [header, ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `AOW-${direction}-${month}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
    toast.success('候选池已导出', { description: 'CSV 仅包含当前合成原型数据。' })
  }

  return (
    <div className="workspace-view">
      <div className="page-heading">
        <div>
          <div className="heading-line"><h1>匹配工作台</h1><span className="prototype-chip">产品原型 · 合成数据</span></div>
          <p>用统一人群语言连接商品与渠道，让每一次推荐都有证据、动作和反馈。</p>
        </div>
        <Button variant="outline" onClick={exportCandidates}><Download size={16} />导出候选池</Button>
      </div>

      <section className="metric-strip" aria-label="原型数据概况">
        <div><span>画像文件</span><strong>{data.meta.sourceCount}</strong><small>份 · 已登记来源</small></div>
        <div><span>候选商品</span><strong>{data.products.length}</strong><small>款 · 事实与实验画像分离</small></div>
        <div><span>数据健康度</span><strong>{data.meta.qualityScore}%</strong><small>四类质量状态进入评分</small></div>
        <div><span>当前快照</span><strong className="snapshot-value">{month}</strong><small>{data.meta.snapshot}</small></div>
      </section>

      <section className="match-shell">
        <div className="match-toolbar">
          <div className="direction-switch" aria-label="匹配方向">
            <button className={direction === 'account-to-product' ? 'active' : ''} onClick={() => selectDirection('account-to-product')}><Radio size={16} /><span>给账号选品</span><ArrowRight size={15} /><Shirt size={16} /></button>
            <button className={direction === 'product-to-account' ? 'active' : ''} onClick={() => selectDirection('product-to-account')}><Shirt size={16} /><span>把品铺账号</span><ArrowRight size={15} /><Radio size={16} /></button>
          </div>
          <div className="source-filter" aria-label="画像来源筛选">
            {([['all', '全部'], ['observed', '事实画像'], ['predicted', '新品预测'], ['proxy', '代理画像']] as const).map(([value, label]) => <button key={value} className={sourceFilter === value ? 'active' : ''} onClick={() => setSourceFilter(value)}>{label}</button>)}
          </div>
        </div>

        <div className="context-bar">
          <label>
            <span>{direction === 'account-to-product' ? '目标账号' : '目标商品'}</span>
            {direction === 'account-to-product' ? (
              <Select value={accountId} onValueChange={setAccountId}><SelectTrigger className="w-full min-h-11"><SelectValue /></SelectTrigger><SelectContent>{data.accounts.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select>
            ) : (
              <Select value={product.id} onValueChange={setProductId}><SelectTrigger className="w-full min-h-11"><SelectValue /></SelectTrigger><SelectContent>{visibleProducts.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select>
            )}
          </label>
          <label><span>画像月份</span><Select value={month} onValueChange={setMonth}><SelectTrigger className="w-full min-h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="2026-10">2026 年 10 月</SelectItem><SelectItem value="2026-09">2026 年 09 月</SelectItem><SelectItem value="2026-08">2026 年 08 月</SelectItem></SelectContent></Select></label>
          <label><span>决策场景</span><Select value={scenario} onValueChange={setScenario}><SelectTrigger className="w-full min-h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="品牌自播 · 日常场">品牌自播 · 日常场</SelectItem><SelectItem value="品牌自播 · 大促场">品牌自播 · 大促场</SelectItem><SelectItem value="达人专场 · 新品测试">达人专场 · 新品测试</SelectItem></SelectContent></Select></label>
          <div className="context-status"><span className="live-dot" />{month} 画像已就绪<small>{scenario}</small></div>
        </div>

        <div className="match-grid">
          <div className="candidate-panel">
            <PanelHeader title={direction === 'account-to-product' ? `${account.shortName} · 商品候选池` : `${product.name} · 账号候选池`} description={direction === 'account-to-product' ? '按当前账号画像排序，拒评项固定置底；点击查看逐维证据。' : '同一商品在所有账号间比较，低分账号明确提示不推荐。'} action={<span className="candidate-count">{direction === 'account-to-product' ? rankedProducts.length : rankedAccounts.length} 个候选</span>} />

            {direction === 'account-to-product' ? (
              <div className="account-context"><div className="account-mark"><Radio size={20} /></div><div><strong>{account.name}</strong><span>{account.note}</span></div><dl><div><dt>女性</dt><dd>{account.female}%</dd></div><div><dt>主力年龄</dt><dd>{account.mainAge}</dd></div><div><dt>高消费</dt><dd>{account.highSpend}%</dd></div></dl></div>
            ) : (
              <div className="account-context"><div className={`product-visual ${product.color}`}><Shirt size={22} /></div><div><strong>{product.name}</strong><span>{product.portrait}</span></div><dl><div><dt>成交价</dt><dd>¥{product.price}</dd></div><div><dt>货盘角色</dt><dd>{product.role}</dd></div><div><dt>有效覆盖</dt><dd>{coverage}%</dd></div></dl></div>
            )}

            <div className="candidate-list">
              {direction === 'account-to-product' ? rankedProducts.map((item, index) => {
                const score = item.scores[account.id]
                const itemQuality = getProductQuality(item)
                const itemSupported = itemQuality !== 'unsupported' && getAccountQuality(account) !== 'unsupported'
                return (
                  <button key={item.id} className={`candidate-row ${item.id === product.id ? 'selected' : ''} ${!itemSupported ? 'unsupported' : ''}`} onClick={() => setProductId(item.id)}>
                    <span className="rank">{String(index + 1).padStart(2, '0')}</span><span className={`product-visual ${item.color}`}><Shirt size={20} /></span>
                    <span className="candidate-main"><span><strong>{item.name}</strong><SourceBadge source={item.source} /></span><small>{item.code} · {item.category} · ¥{item.price.toFixed(2)}</small><em>{itemSupported ? item.strengths[0] : item.qualityNote ?? '核心画像缺失，拒绝输出总分。'}</em></span>
                    <span className="candidate-role"><span>{item.role}</span><QualityPill quality={qualityLabels[itemQuality]} /></span>
                    <span className="candidate-score">{itemSupported ? <><strong>{score.toFixed(1)}</strong><GradeBadge score={score} /></> : <><strong>—</strong><span className="grade-badge grade-c">拒评</span></>}</span><ChevronRight size={17} className="row-chevron" />
                  </button>
                )
              }) : rankedAccounts.map((item, index) => {
                const score = product.scores[item.id]
                return (
                  <button key={item.id} className={`candidate-row ${item.id === account.id ? 'selected' : ''}`} onClick={() => setAccountId(item.id)}>
                    <span className="rank">{String(index + 1).padStart(2, '0')}</span><span className="account-mark"><Radio size={20} /></span>
                    <span className="candidate-main"><span><strong>{item.name}</strong><span className="channel-tag">{item.type}</span>{supported && score < 60 && <span className="channel-tag reject-tag">不推荐</span>}</span><small>{item.mainAge} · 女性 {item.female}% · 高消费 {item.highSpend}%</small><em>{supported && score < 60 ? product.risk : item.segments.join(' / ')}</em></span>
                    <span className="candidate-role"><span>{item.type}</span><QualityPill quality={qualityLabels[getAccountQuality(item)]} /></span>
                    <span className="candidate-score">{supported ? <><strong>{score.toFixed(1)}</strong><GradeBadge score={score} /></> : <><strong>—</strong><span className="grade-badge grade-c">拒评</span></>}</span><ChevronRight size={17} className="row-chevron" />
                  </button>
                )
              })}
            </div>
            <div className="match-footnote"><CircleAlert size={15} /><span>匹配度表示画像契合与客单承接，不代表销量、账号承载力或爆品概率；核心缺失时拒绝评分。</span></div>
          </div>

          <aside className="diagnostic-panel">
            <div className="diagnostic-topline"><span>匹配诊断</span><div className="diagnostic-badges"><QualityPill quality={qualityLabels[quality]} /><SourceBadge source={product.source} /></div></div>
            {supported ? (
              <div className="score-summary"><ScoreRing score={activeScore} /><div><GradeBadge score={activeScore} /><h3>{product.name}</h3><p>{account.shortName}</p><small>有效维度覆盖率 {coverage}%</small></div></div>
            ) : (
              <div className="unsupported-score"><ShieldAlert size={32} /><div><span>暂不支持 · 拒绝输出总分</span><h3>{product.name}</h3><p>{product.qualityNote ?? account.qualityNote ?? '核心基础画像缺失，无法用占位值生成可信评分。'}</p></div></div>
            )}
            {product.source === 'predicted' && <div className="experimental-note"><Sparkles size={16} /><span>模型置信度 {Math.round((product.confidence ?? 0) * 100)}%，上市前仅作实验性候选。</span></div>}
            {product.source === 'proxy' && <div className="experimental-note proxy-note"><Database size={16} /><span>{product.qualityNote ?? '使用独立代理画像，必须披露代理逻辑与适用限制。'}</span></div>}
            {supported ? <div className="dimension-list"><DimensionBar label="P" hint="基础人群" value={dimensions.p} /><DimensionBar label="L" hint="风格心智" value={dimensions.l} /><DimensionBar label="S" hint="场景机制" value={dimensions.s} /></div> : <div className="quality-refusal"><strong>为什么拒评？</strong><p>缺少核心 P 层事实或有效样本时，不按零分、均值或固定占位分继续计算。可记录“暂缓观察”，将补数动作写入反馈。</p></div>}
            <div className="evidence-block"><h4>{supported ? '关键匹配依据' : '当前可用信息'}</h4><ul>{product.strengths.map((item) => <li key={item}><Check size={14} />{item}</li>)}</ul></div>
            {highSalesLowMatch && <div className="risk-note mismatch-alert"><CircleAlert size={16} /><p><strong>高销售低匹配预警：</strong>该款月销 {product.monthlySales?.toLocaleString() ?? '—'} 件，但当前画像匹配仅 {activeScore.toFixed(1)} 分，不能用销量掩盖人群错配。</p></div>}
            <div className="risk-note"><CircleAlert size={16} /><p>{product.risk}</p></div>
            <div className={`advice-block ${supported && activeScore < 60 ? 'negative-advice' : ''}`}><span>{!supported ? '建议补数动作' : activeScore < 60 ? '不建议铺货 · 调整建议' : '货品调整建议'}</span><p>{supported ? product.advice : '先补充至少一个完整月度切片的核心成交画像与有效样本，再重新计算；此前不进入主推货盘。'}</p></div>
            <div className="diagnostic-actions"><Button variant="outline" onClick={() => setEvidenceOpen(true)}><FileSearch size={16} />数据血缘</Button><Button onClick={openDecision}>{supported ? '记录决策' : '记录补数决策'}<ArrowUpRight size={16} /></Button></div>
          </aside>
        </div>
      </section>

      <Dialog open={evidenceOpen} onOpenChange={setEvidenceOpen}>
        <DialogContent className="evidence-dialog">
          <DialogHeader><DialogTitle>评分证据与数据血缘</DialogTitle><DialogDescription>{product.name} × {account.name} · {month}</DialogDescription></DialogHeader>
          <div className="lineage-flow">
            <div><Database size={18} /><span>原始来源</span><strong>{product.source === 'observed' ? '平台成交画像 CSV' : product.source === 'proxy' ? '同品类近 60 天成交聚合' : '商品信息表 · 客观属性'}</strong><small>只读输入 · 来源类型 {product.source}</small></div><ArrowDownUp size={18} />
            <div><Box size={18} /><span>标准化与画像</span><strong>{product.source === 'observed' || product.source === 'proxy' ? '标签归一化 v0.1' : 'portrait-predictor v0.6'}</strong><small>{qualityLabels[quality]} · 有效覆盖率 {coverage}%</small></div><ArrowDownUp size={18} />
            <div><FileSearch size={18} /><span>匹配计算</span><strong>match-kernel rules-v0.1</strong><small>{supported ? 'P / L / S 分层 · 缺失维度不重补占位值' : '核心缺失 · 已停止总分计算'}</small></div>
          </div>
          <div className="dialog-disclaimer">这是原型中的血缘展示。接入真实数据后，每个节点应对应可回放的文件、代码与版本记录。</div>
        </DialogContent>
      </Dialog>

      <Dialog open={decisionOpen} onOpenChange={(open) => { setDecisionOpen(open); if (!open) setDecisionError('') }}>
        <DialogContent>
          <DialogHeader><DialogTitle>记录人工业务决策</DialogTitle><DialogDescription>{account.shortName} × {product.name} · 评分只是证据，人工动作才进入反馈闭环。</DialogDescription></DialogHeader>
          <div className="form-stack">
            <Label>人工决策结论</Label>
            <Select value={decisionType} onValueChange={(value) => setDecisionType(value as DecisionType)}><SelectTrigger className="w-full min-h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="accepted" disabled={!supported}>采纳推荐</SelectItem><SelectItem value="adjusted" disabled={!supported}>采纳调整建议</SelectItem><SelectItem value="rejected">拒绝推荐</SelectItem><SelectItem value="deferred">暂缓观察</SelectItem></SelectContent></Select>
            <Label htmlFor="decision-action">拟执行业务动作</Label><Textarea id="decision-action" value={decisionAction} onChange={(event) => setDecisionAction(event.target.value)} className="min-h-24 text-base" />
            <Label htmlFor="decision-note">业务备注 / 拒绝理由</Label><Textarea id="decision-note" value={decisionNote} onChange={(event) => setDecisionNote(event.target.value)} placeholder="例如：库存尺码不齐，即使高分也不主推；或先小流量测试再决定。" className="min-h-24 text-base" />
            {decisionError && <p className="form-error" role="alert">{decisionError}</p>}
            <p className="form-hint">决策保存到当前浏览器。拒绝与暂缓必须记录原因，避免反馈数据只保留“采纳成功”样本。</p>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setDecisionOpen(false)}>取消</Button><Button onClick={submitDecision}>保存到反馈闭环</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
