import { useState } from 'react'
import { ArrowRight, Beaker, CheckCircle2, CircleX, FileCode2, GitCommitHorizontal, Info, LockKeyhole, Scale, ShieldAlert, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PanelHeader } from '@/components/prototype/Primitives'
import type { Product, PrototypeData } from '@/types'

const dimensionResults = [
  { name: '预测性别', lift: 0.0189, pass: true },
  { name: '预测年龄', lift: 0.0015, pass: false },
  { name: '预测购买力', lift: 0.0199, pass: true },
  { name: '城市等级', lift: 0.0046, pass: true },
  { name: '策略人群', lift: 0.0144, pass: true },
  { name: '人生阶段', lift: -0.0018, pass: false },
]

export default function ModelAssets({ data, onGenerated }: { data: PrototypeData; onGenerated: (product: Product) => void }) {
  const [selected, setSelected] = useState(data.models[0].name)
  const [protocolOpen, setProtocolOpen] = useState(false)
  const [sandboxOpen, setSandboxOpen] = useState(false)
  const [name, setName] = useState('羊驼毛翻领短款大衣')
  const [category, setCategory] = useState('大衣')
  const [price, setPrice] = useState('589')
  const [fabric, setFabric] = useState('羊驼毛 / 澳毛天然纤维')
  const [fit, setFit] = useState('H 型微廓形')
  const [error, setError] = useState('')
  const model = data.models.find((item) => item.name === selected) ?? data.models[0]
  const isPredictor = model.name === 'portrait-predictor'

  const generatePortrait = () => {
    const numericPrice = Number(price)
    if (!name.trim()) {
      setError('请填写新品名称。')
      return
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setError('请输入有效的预期成交价格。')
      return
    }
    if (!fabric.trim()) {
      setError('请填写客观面料属性。')
      return
    }
    const scores = numericPrice >= 500
      ? { 'acc-semir': 85.2, 'acc-flagship': 82.6, 'acc-young': 51.4, 'acc-card': 61.8 }
      : numericPrice <= 180
        ? { 'acc-semir': 82.1, 'acc-flagship': 86.4, 'acc-young': 90.2, 'acc-card': 88.7 }
        : { 'acc-semir': 86.8, 'acc-flagship': 84.3, 'acc-young': 76.5, 'acc-card': 81.9 }
    const timestamp = Date.now()
    const product: Product = {
      id: `p-sandbox-${timestamp}`,
      code: `NEW-DEMO-${String(timestamp).slice(-6)}`,
      name: name.trim(),
      category,
      price: numericPrice,
      source: 'predicted',
      quality: 'degraded',
      coverage: 80,
      qualityNote: '演示画像仅由当前客观属性按前端规则生成，策略人群与人生阶段维度未参与。',
      role: '新品候选 · 待验真',
      color: 'olive',
      confidence: 0.7,
      portrait: `演示预测：${fit} · ${fabric.trim()}`,
      strengths: ['仅使用名称、品类、价格、面料和版型等客观属性', '预测画像与事实画像保持分离', '可直接进入共享匹配内核比较账号'],
      risk: '这是用于验证产品流程的前端演示画像，不是模型训练或真实预测结果；上市后必须以真实成交画像验真。',
      advice: '先小流量进入高匹配账号，保留人工决策；上市后回收真实画像和经营结果，再调整模型与规则。',
      scores,
    }
    setSandboxOpen(false)
    setError('')
    toast.success('演示画像已生成并送入匹配', { description: '全程保留“预测画像 · 实验”标识。' })
    onGenerated(product)
  }

  return (
    <div className="workspace-view">
      <div className="page-heading">
        <div><div className="heading-line"><h1>模型与规则资产</h1><span className="prototype-chip">来源可溯 · 门槛可见</span></div><p>模型可运行不等于可生产，历史指标也不自动继承为新产品结论。</p></div>
        <div className="heading-actions"><Button variant="outline" onClick={() => setProtocolOpen(true)}><Scale size={16} />验证协议</Button><Button onClick={() => setSandboxOpen(true)}><Sparkles size={16} />新建演示画像</Button></div>
      </div>

      <div className="model-layout">
        <section className="model-list-panel">
          <PanelHeader title="资产清单" description="预测模型与匹配规则分别治理，通过统一契约进入产品。" />
          <div className="model-list">
            {data.models.map((item) => (
              <button key={item.name} className={selected === item.name ? 'selected' : ''} onClick={() => setSelected(item.name)}>
                <span className="model-icon">{item.name === 'portrait-predictor' ? <Beaker size={20} /> : <FileCode2 size={20} />}</span>
                <span><strong>{item.name}</strong><small>{item.version} · {item.baseline}</small></span>
                <span className={`model-stage ${item.stage === '实验基线' ? 'experimental' : 'calibrating'}`}>{item.stage}</span>
                <ArrowRight size={16} />
              </button>
            ))}
          </div>
          <div className="model-boundary"><LockKeyhole size={18} /><div><strong>生产晋级由证据与人工授权决定</strong><p>模型包、匹配规则和平台画像均保留版本；失败结论留痕，不用较早成功覆盖最新失败。</p></div></div>
        </section>

        <section className="model-detail-panel">
          <div className="model-detail-head"><div><span className="detail-label">{model.name}</span><h2>{model.version}</h2><p>{model.description}</p></div><span className={`model-stage ${model.stage === '实验基线' ? 'experimental' : 'calibrating'}`}>{model.status}</span></div>
          <div className="model-facts"><div><span>对照基线</span><strong>{model.baseline}</strong></div><div><span>核心证据</span><strong>{model.metric}</strong></div><div><span>当前阶段</span><strong>{model.stage}</strong></div></div>

          {isPredictor ? (
            <>
              <div className="baseline-comparison">
                <div><span>模型 JS 相似度</span><strong>0.9188</strong><i><b style={{ width: '91.88%' }} /></i></div>
                <div><span>账号均值基线</span><strong>0.9092</strong><i><b style={{ width: '90.92%' }} /></i></div>
                <p>归档移植自测的宏平均 JS 提升为 +0.0096；幅度很小，必须结合逐维显著性与生产门槛判断。</p>
              </div>
              <div className="dimension-results">
                <h3>六维提升与门槛信号</h3>
                {dimensionResults.map((item) => (
                  <div key={item.name}><span>{item.pass ? <CheckCircle2 size={16} /> : <CircleX size={16} />}{item.name}</span><i><b className={item.lift < 0 ? 'negative' : ''} style={{ width: `${Math.max(4, Math.abs(item.lift) * 1800)}%` }} /></i><strong className={item.lift < 0 ? 'negative-text' : ''}>{item.lift > 0 ? '+' : ''}{item.lift.toFixed(4)}</strong></div>
                ))}
              </div>
              <div className="gate-result"><ShieldAlert size={20} /><div><strong>科学门槛未通过 · 仅作实验基线</strong><p>人生阶段提升为负，高变异维度未达到显著性要求；真实数据重训前不进入 Production。</p></div></div>
            </>
          ) : (
            <div className="rule-contract">
              <h3>共享匹配内核契约</h3>
              <div><span>01</span><p><strong>两个画像入口</strong>事实画像与预测画像进入同一评分函数，不复制第二套规则。</p></div>
              <div><span>02</span><p><strong>有效维度重归一</strong>缺失维度明确剔除并展示覆盖率，不按零分或固定占位分处理。</p></div>
              <div><span>03</span><p><strong>建议与证据绑定</strong>调整建议来自可解释差异，不将匹配度包装成销量承诺。</p></div>
              <div><span>04</span><p><strong>权重待业务校准</strong>只有真实采纳和经营结果进入观察窗后，才启动权重回测。</p></div>
            </div>
          )}
        </section>
      </div>

      <section className="asset-lineage">
        <GitCommitHorizontal size={20} /><div><strong>从实验到产品，需要一条完整证据链</strong><p>数据契约 → 冻结切分 → 训练管线 → 独立重算 → 模型包 → Staging → 业务验真 → 人工晋级</p></div><span>当前原型不执行训练</span>
      </section>

      <Dialog open={protocolOpen} onOpenChange={setProtocolOpen}>
        <DialogContent className="protocol-dialog">
          <DialogHeader><DialogTitle>模型验证协议</DialogTitle><DialogDescription>适用于新品画像预测进入双向匹配前的最低检查。</DialogDescription></DialogHeader>
          <ol className="protocol-list">
            <li><span>1</span><div><strong>输入白名单</strong><p>只使用商品客观属性，人工目标画像和人工卖点不得泄漏进预测路径。</p></div></li>
            <li><span>2</span><div><strong>冻结数据切分</strong><p>训练、调参、留出和未来预测分别登记，优先验证跨期泛化。</p></div></li>
            <li><span>3</span><div><strong>朴素基线对照</strong><p>至少与账号均值画像比较，不能只报告模型自身的 Top1 或分布指标。</p></div></li>
            <li><span>4</span><div><strong>确定性独立重算</strong><p>指标由固定代码从交付物重算，不采用模型或 Agent 自报数字。</p></div></li>
            <li><span>5</span><div><strong>上市后验真</strong><p>真实画像与经营结果回收后，再决定重训、保留实验或晋级。</p></div></li>
          </ol>
          <div className="dialog-disclaimer"><Info size={15} />当前页面只展示协议与历史参考结果，未在本原型中重新运行训练或测试。</div>
        </DialogContent>
      </Dialog>

      <Dialog open={sandboxOpen} onOpenChange={(open) => { setSandboxOpen(open); if (!open) setError('') }}>
        <DialogContent className="sandbox-dialog">
          <DialogHeader><DialogTitle>新品客观属性 → 演示画像</DialogTitle><DialogDescription>验证 ModelEvol 到双向匹配的产品链路，不执行真实模型训练或推理。</DialogDescription></DialogHeader>
          <div className="dialog-disclaimer"><LockKeyhole size={15} />输入白名单仅包含客观商品属性；人工目标人群、企划预期客群和历史主推账号不得进入。</div>
          <div className="form-stack">
            <Label htmlFor="sandbox-name">新品名称</Label><Input id="sandbox-name" value={name} onChange={(event) => setName(event.target.value)} className="min-h-11" />
            <div className="form-two-columns">
              <div className="form-stack"><Label>品类</Label><Select value={category} onValueChange={setCategory}><SelectTrigger className="w-full min-h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="大衣">大衣</SelectItem><SelectItem value="羽绒服">羽绒服</SelectItem><SelectItem value="针织内搭">针织内搭</SelectItem><SelectItem value="裤装">裤装</SelectItem></SelectContent></Select></div>
              <div className="form-stack"><Label htmlFor="sandbox-price">预期成交价（元）</Label><Input id="sandbox-price" type="number" min="1" value={price} onChange={(event) => setPrice(event.target.value)} className="min-h-11" /></div>
            </div>
            <Label htmlFor="sandbox-fabric">面料材质</Label><Input id="sandbox-fabric" value={fabric} onChange={(event) => setFabric(event.target.value)} className="min-h-11" />
            <Label>版型</Label><Select value={fit} onValueChange={setFit}><SelectTrigger className="w-full min-h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="H 型微廓形">H 型微廓形</SelectItem><SelectItem value="修身基础">修身基础</SelectItem><SelectItem value="宽松包容">宽松包容</SelectItem></SelectContent></Select>
            {error && <p className="form-error" role="alert">{error}</p>}
            <p className="form-hint">生成结果仅用于产品交互演示，将保存在当前浏览器，并自动进入“把品铺账号”。</p>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setSandboxOpen(false)}>取消</Button><Button onClick={generatePortrait}><Sparkles size={16} />生成并送入匹配</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
