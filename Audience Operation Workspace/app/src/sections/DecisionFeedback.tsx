import { useMemo, useState } from 'react'
import { ArrowRight, CheckCircle2, ClipboardCheck, Download, MessageSquareText, RefreshCcw, ShieldAlert, Target } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { Decision, DecisionType } from '@/types'

interface Props {
  decisions: Decision[]
  onUpdate: (decision: Decision) => void
}

type Filter = 'all' | 'pending' | 'done' | 'accepted' | 'rejected'

const decisionLabels: Record<DecisionType, string> = {
  accepted: '采纳推荐',
  adjusted: '采纳调整',
  rejected: '拒绝推荐',
  deferred: '暂缓观察',
}

export default function DecisionFeedback({ decisions, onUpdate }: Props) {
  const [filter, setFilter] = useState<Filter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [outcome, setOutcome] = useState('支持原推荐')
  const [result, setResult] = useState('')
  const [error, setError] = useState('')

  const visible = useMemo(() => decisions.filter((item) => {
    const type = item.decision ?? 'accepted'
    if (filter === 'all') return true
    if (filter === 'accepted') return type === 'accepted' || type === 'adjusted'
    if (filter === 'rejected') return type === 'rejected'
    return item.status === filter
  }), [decisions, filter])
  const selected = decisions.find((item) => item.id === selectedId)
  const doneCount = decisions.filter((item) => item.status === 'done').length
  const pendingCount = decisions.length - doneCount
  const adoptedCount = decisions.filter((item) => (item.decision ?? 'accepted') === 'accepted' || item.decision === 'adjusted').length
  const highScoreRejected = decisions.filter((item) => item.decision === 'rejected' && (item.scoreValue ?? Number.parseFloat(item.match)) >= 80).length

  const openResult = (decision: Decision) => {
    setSelectedId(decision.id)
    setResult(decision.result)
    setOutcome('支持原推荐')
    setError('')
  }

  const saveResult = () => {
    if (!selected) return
    if (result.trim().length < 6) {
      setError('请至少填写 6 个字，说明实际结果与判断依据。')
      return
    }
    onUpdate({ ...selected, status: 'done', result: `[${outcome}] ${result.trim()}` })
    toast.success('实际结果已记录', { description: '这条反馈可进入后续规则校准与模型验真。' })
    setSelectedId(null)
    setError('')
  }

  const exportFeedback = () => {
    const rows = decisions.map((item) => [item.id, item.date, item.title, item.match, decisionLabels[item.decision ?? 'accepted'], item.action, item.note ?? '', item.status, item.result])
    const csv = '\uFEFF' + [['ID', '日期', '决策对象', '匹配分', '人工决策', '动作', '业务备注', '结果状态', '实际结果'], ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'AOW-decision-feedback.csv'
    anchor.click()
    URL.revokeObjectURL(url)
    toast.success('决策反馈已导出')
  }

  return (
    <div className="workspace-view">
      <div className="page-heading">
        <div><div className="heading-line"><h1>决策反馈</h1><span className="prototype-chip">业务验证闭环</span></div><p>不仅记录“采纳成功”，也保留拒绝、调整和暂缓原因，避免校准样本失真。</p></div>
        <Button variant="outline" onClick={exportFeedback}><Download size={16} />导出反馈</Button>
      </div>

      <section className="feedback-metrics">
        <div><Target size={20} /><span>累计决策<strong>{decisions.length}</strong><small>来自两条匹配路径</small></span></div>
        <div><CheckCircle2 size={20} /><span>人工采纳率<strong>{decisions.length ? Math.round(adoptedCount / decisions.length * 100) : 0}%</strong><small>{adoptedCount} 条采纳或调整</small></span></div>
        <div><RefreshCcw size={20} /><span>等待结果<strong>{pendingCount}</strong><small>{doneCount} 条已回收结果</small></span></div>
        <div><ShieldAlert size={20} /><span>高分拒绝<strong>{highScoreRejected}</strong><small>识别库存与场景盲区</small></span></div>
      </section>

      <section className="feedback-panel">
        <div className="feedback-toolbar"><div><h2>决策与结果台账</h2><p>记录“推荐了什么、人工如何判断、业务做了什么、后来发生了什么”。</p></div><div className="source-filter feedback-filters">{([['all', '全部'], ['accepted', '已采纳'], ['rejected', '已拒绝'], ['pending', '待结果'], ['done', '已验真']] as const).map(([value, label]) => <button key={value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{label}</button>)}</div></div>
        <div className="decision-list">
          {visible.map((decision) => (
            <article key={decision.id} className="decision-row">
              <div className={`decision-status ${decision.status}`}>{decision.status === 'done' ? <CheckCircle2 size={18} /> : <RefreshCcw size={18} />}</div>
              <div className="decision-main"><div><strong>{decision.title}</strong><span className={`decision-type ${decision.decision ?? 'accepted'}`}>{decisionLabels[decision.decision ?? 'accepted']}</span><span className={`feedback-state ${decision.status}`}>{decision.status === 'done' ? '已验真' : '待结果'}</span></div><small>{decision.date} · 匹配 {decision.match}</small><p>{decision.action}</p>{decision.note && <blockquote><strong>人工备注：</strong>{decision.note}</blockquote>}{decision.result && <blockquote><strong>实际结果：</strong>{decision.result}</blockquote>}</div>
              <Button variant="outline" onClick={() => openResult(decision)}><MessageSquareText size={16} />{decision.status === 'done' ? '更新结果' : '记录结果'}</Button>
            </article>
          ))}
          {visible.length === 0 && <div className="empty-state"><ClipboardCheck size={28} /><strong>当前筛选下没有记录</strong><p>切换筛选，或在匹配工作台记录一条人工决策。</p><Button variant="outline" onClick={() => setFilter('all')}>查看全部<ArrowRight size={15} /></Button></div>}
        </div>
      </section>

      <section className="calibration-loop">
        <div><span>推荐</span><strong>统一匹配内核</strong></div><ArrowRight size={17} /><div><span>人工决策</span><strong>采纳 · 调整 · 拒绝</strong></div><ArrowRight size={17} /><div><span>结果</span><strong>真实经营反馈</strong></div><ArrowRight size={17} /><div><span>校准</span><strong>规则与模型版本</strong></div>
      </section>

      <Dialog open={Boolean(selectedId)} onOpenChange={(open) => { if (!open) setSelectedId(null) }}>
        <DialogContent>
          <DialogHeader><DialogTitle>记录实际经营结果</DialogTitle><DialogDescription>{selected?.title} · {selected?.match}</DialogDescription></DialogHeader>
          <div className="form-stack">
            <Label>结果对原推荐的支持程度</Label>
            <Select value={outcome} onValueChange={setOutcome}><SelectTrigger className="w-full min-h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="支持原推荐">支持原推荐</SelectItem><SelectItem value="部分支持">部分支持</SelectItem><SelectItem value="不支持原推荐">不支持原推荐</SelectItem><SelectItem value="无法判断">暂时无法判断</SelectItem></SelectContent></Select>
            <Label htmlFor="actual-result">实际结果与依据</Label>
            <Textarea id="actual-result" value={result} onChange={(event) => setResult(event.target.value)} placeholder="例如：调整排品后观察一周，成交、退货或毛利出现了什么变化？哪些因素无法排除？" className="min-h-32 text-base" />
            {error && <p className="form-error" role="alert">{error}</p>}
            <p className="form-hint">原型只保存到当前浏览器，不连接真实业务系统。不要在此录入敏感经营数据。</p>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setSelectedId(null)}>取消</Button><Button onClick={saveResult}>保存反馈</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
