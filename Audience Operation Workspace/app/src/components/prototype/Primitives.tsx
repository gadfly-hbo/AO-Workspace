import type { ReactNode } from 'react'
import { FlaskConical, GitBranch, ShieldCheck } from 'lucide-react'
import type { SourceType } from '@/types'

export function ScoreRing({ score, size = 92 }: { score: number; size?: number }) {
  const radius = 38
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (score / 100) * circumference
  const tone = score >= 80 ? 'var(--score-a)' : score >= 60 ? 'var(--score-b)' : 'var(--score-c)'
  return (
    <div className="score-ring" style={{ width: size, height: size }} aria-label={`匹配度 ${score} 分`}>
      <svg viewBox="0 0 92 92" role="img" aria-hidden="true">
        <circle className="score-ring-track" cx="46" cy="46" r={radius} />
        <circle className="score-ring-value" cx="46" cy="46" r={radius} stroke={tone} strokeDasharray={circumference} strokeDashoffset={offset} />
      </svg>
      <div className="score-ring-label"><strong>{score.toFixed(1)}</strong><span>匹配度</span></div>
    </div>
  )
}

export function SourceBadge({ source }: { source: SourceType }) {
  if (source === 'observed') return <span className="source-badge observed"><ShieldCheck size={12} />事实画像</span>
  if (source === 'proxy') return <span className="source-badge proxy"><GitBranch size={12} />代理画像</span>
  return <span className="source-badge predicted"><FlaskConical size={12} />预测画像 · 实验</span>
}

export function GradeBadge({ score }: { score: number }) {
  const grade = score >= 80 ? 'A' : score >= 60 ? 'B' : 'C'
  return <span className={`grade-badge grade-${grade.toLowerCase()}`}>{grade} 级</span>
}

export function DimensionBar({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="dimension-row">
      <div className="dimension-meta"><span><b>{label}</b><small>{hint}</small></span><strong>{Math.round(value)}</strong></div>
      <div className="dimension-track" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>
    </div>
  )
}

export function PanelHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="panel-header"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>
}

export function QualityPill({ quality }: { quality: string }) {
  const tone = quality === '完整支持' || quality === '已登记'
    ? 'good'
    : quality === '降级支持' || quality === '需复核'
      ? 'warn'
      : quality === '代理支持'
        ? 'proxy'
        : quality === '暂不支持'
          ? 'bad'
          : 'neutral'
  return <span className={`quality-pill ${tone}`}><i />{quality}</span>
}
