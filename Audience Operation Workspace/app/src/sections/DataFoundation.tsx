import { useState } from 'react'
import {
  ArrowRight,
  Braces,
  CheckCircle2,
  Database,
  FileInput,
  FileSpreadsheet,
  GitBranch,
  PackageCheck,
  Plus,
  ScanSearch,
  ShieldCheck,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PanelHeader, QualityPill } from '@/components/prototype/Primitives'
import type { DataSource, PrototypeData } from '@/types'

const flowSteps = [
  { id: 'task', label: '业务任务', detail: '先定义谁在什么场景下做什么动作，不用“经营分析”替代具体任务。', icon: ScanSearch },
  { id: 'contract', label: '产品契约', detail: '从双向匹配反推商品、账号、画像、价格和反馈字段。', icon: Braces },
  { id: 'source', label: '来源登记', detail: '登记原始文件、平台、月份、责任人和权威性，原始数据只读。', icon: FileInput },
  { id: 'quality', label: '质量分档', detail: '按用途区分完整、降级、代理和暂不支持，不静默填满字段。', icon: ShieldCheck },
  { id: 'action', label: '产品动作', detail: '输出候选池、错配诊断和货品调整建议，由业务人员确认。', icon: PackageCheck },
  { id: 'feedback', label: '反馈沉淀', detail: '记录采纳与经营结果，验证有效后再晋升公共规则或数据资产。', icon: GitBranch },
]

export default function DataFoundation({ data }: { data: PrototypeData }) {
  const [activeFlow, setActiveFlow] = useState('contract')
  const [contractId, setContractId] = useState(data.contracts[2].id)
  const [sources, setSources] = useState<DataSource[]>(data.sources)
  const [importOpen, setImportOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [sourceName, setSourceName] = useState('')
  const [error, setError] = useState('')

  const contract = data.contracts.find((item) => item.id === contractId) ?? data.contracts[0]
  const currentFlow = flowSteps.find((item) => item.id === activeFlow) ?? flowSteps[0]

  const submitImport = () => {
    if (!file) {
      setError('请选择一个 CSV 或 Excel 文件。')
      return
    }
    if (!sourceName.trim()) {
      setError('请填写数据源名称，便于后续追溯。')
      return
    }
    setSources((items) => [...items, { name: sourceName.trim(), format: `${file.name.split('.').pop()?.toUpperCase() ?? 'FILE'} · 本地原型`, status: '需复核', quality: 50 }])
    toast.success('数据源已登记到原型', { description: '仅登记文件名，未上传或解析真实内容。' })
    setImportOpen(false)
    setFile(null)
    setSourceName('')
    setError('')
  }

  return (
    <div className="workspace-view">
      <div className="page-heading">
        <div>
          <div className="heading-line"><h1>数据底座</h1><span className="prototype-chip">产品驱动建设</span></div>
          <p>预置数据要薄，公共控制要厚；数据资产从真实产品闭环中生长。</p>
        </div>
        <Button onClick={() => setImportOpen(true)}><Plus size={16} />登记数据源</Button>
      </div>

      <section className="data-principle">
        <div><Database size={22} /><span>源头是数据产品，关键是可信底层</span></div>
        <p>先让一条业务路线可信地跑通，再把复用的身份、语义、质量和计算规则沉淀为公共能力。</p>
      </section>

      <section className="foundation-section">
        <PanelHeader title="从产品动作反推数据建设" description="点击任一环节，查看它在 Audience Operation Workspace 中的具体职责。" />
        <div className="product-flow">
          {flowSteps.map((step, index) => {
            const Icon = step.icon
            return (
              <div className="flow-item" key={step.id}>
                <button className={activeFlow === step.id ? 'active' : ''} onClick={() => setActiveFlow(step.id)}>
                  <Icon size={18} /><span>{step.label}</span>
                </button>
                {index < flowSteps.length - 1 && <ArrowRight size={15} className="flow-arrow" />}
              </div>
            )
          })}
        </div>
        <div className="flow-detail"><currentFlow.icon size={18} /><div><strong>{currentFlow.label}</strong><p>{currentFlow.detail}</p></div></div>
      </section>

      <div className="foundation-grid">
        <section className="contract-panel">
          <PanelHeader title="最小数据契约" description="不是先建宽表，而是先注册产品需要的实体、语义与质量边界。" />
          <div className="contract-list">
            {data.contracts.map((item) => (
              <button key={item.id} className={contract.id === item.id ? 'selected' : ''} onClick={() => setContractId(item.id)}>
                <span className="contract-icon"><Braces size={18} /></span>
                <span className="contract-copy"><strong>{item.name}</strong><small>{item.domain} · {item.fields} 个核心字段</small></span>
                <QualityPill quality={item.quality} />
                <span className="coverage-value">{item.coverage}%</span>
              </button>
            ))}
          </div>
        </section>

        <aside className="contract-detail">
          <span className="detail-label">当前契约</span>
          <h2>{contract.name}</h2>
          <p>{contract.description}</p>
          <dl>
            <div><dt>业务 Owner</dt><dd>{contract.owner}</dd></div>
            <div><dt>所属层次</dt><dd>{contract.domain}</dd></div>
            <div><dt>核心字段</dt><dd>{contract.fields}</dd></div>
            <div><dt>当前状态</dt><dd><QualityPill quality={contract.quality} /></dd></div>
          </dl>
          <div className="coverage-block"><div><span>字段可用覆盖率</span><strong>{contract.coverage}%</strong></div><div className="coverage-track"><span style={{ width: `${contract.coverage}%` }} /></div></div>
          <div className="contract-rule"><ShieldCheck size={17} /><p>{contract.quality === '降级支持' ? '缺失毛利或售罄字段时，关闭对应分析，不用代理值维持完整承诺。' : contract.quality === '待积累' ? '反馈不足时不校准权重，先积累真实采纳与经营结果。' : '所有引用必须带身份、来源、月份、口径和版本。'}</p></div>
        </aside>
      </div>

      <section className="source-registry">
        <PanelHeader title="数据源登记与质量状态" description="原型仅展示登记和质量语义，不读取或上传真实业务文件。" action={<span className="candidate-count">{sources.length} 个来源</span>} />
        <div className="source-table" role="table" aria-label="数据源清单">
          <div className="source-table-head" role="row"><span>数据源</span><span>格式与范围</span><span>状态</span><span>质量分</span></div>
          {sources.map((source, index) => (
            <div className="source-table-row" role="row" key={`${source.name}-${index}`}>
              <span><FileSpreadsheet size={17} /><strong>{source.name}</strong></span>
              <span>{source.format}</span>
              <span><QualityPill quality={source.status} /></span>
              <span className="source-quality"><strong>{source.quality}</strong><i><b style={{ width: `${source.quality}%` }} /></i></span>
            </div>
          ))}
        </div>
        <div className="quality-legend">
          <span><CheckCircle2 size={15} />完整支持：正常提供功能</span>
          <span><ShieldCheck size={15} />降级支持：关闭受影响维度</span>
          <span><GitBranch size={15} />代理支持：披露代理逻辑与误差</span>
          <span><ScanSearch size={15} />暂不支持：核心事实缺失时拒绝评分</span>
        </div>
      </section>

      <Dialog open={importOpen} onOpenChange={(open) => { setImportOpen(open); if (!open) setError('') }}>
        <DialogContent>
          <DialogHeader><DialogTitle>登记本地数据源</DialogTitle><DialogDescription>产品原型只记录文件元数据，不上传、不解析文件内容。</DialogDescription></DialogHeader>
          <div className="form-stack">
            <Label htmlFor="source-name">数据源名称</Label>
            <Input id="source-name" value={sourceName} onChange={(event) => setSourceName(event.target.value)} placeholder="例如：2026 年 11 月直播账号画像" className="min-h-11" />
            <Label htmlFor="source-file">选择文件</Label>
            <label htmlFor="source-file" className="file-drop"><Upload size={22} /><strong>{file ? file.name : '选择 CSV 或 Excel 文件'}</strong><span>{file ? `${Math.max(1, Math.round(file.size / 1024))} KB · 仅在当前页面登记` : '真实接入时仍需契约、质量和权限校验'}</span></label>
            <input id="source-file" className="sr-only" type="file" accept=".csv,.xlsx,.xls" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setImportOpen(false)}>取消</Button><Button onClick={submitImport}>登记到原型</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
