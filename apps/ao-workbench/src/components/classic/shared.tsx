/**
 * 传统模式共享小组件：选择行、指标卡、中文五维雷达、四象限图、数据表。
 * 只使用 tokens.css 中的设计令牌；不引入第三方图表库与 CDN。
 */
import type { KeyboardEvent, ReactNode } from 'react';
import type { ClassicModule, ClassicState, Quadrant, WorkbenchState } from '@/types';
import { Badge, Fold } from '@/components/ui';
import { quadMeta } from '@/lib/fixtures';

export interface ClassicPageProps {
  readonly state: WorkbenchState;
  readonly onPatch: (patch: Partial<ClassicState>) => void;
  readonly onAction: (request: import('@/types').ActionRequest) => void;
  readonly onJump: (module: ClassicModule) => void;
}

export function SelectRow({
  active,
  ariaLabel,
  onSelect,
  children,
}: {
  readonly active: boolean;
  readonly ariaLabel: string;
  readonly onSelect: () => void;
  readonly children: ReactNode;
}): ReactNode {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect();
    }
  };
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-pressed={active}
      className={`select-item ${active ? 'is-active' : ''}`}
      onClick={onSelect}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  );
}

export function MetricCard({
  title,
  score,
  suffix,
  level,
}: {
  readonly title: string;
  readonly score: number | null;
  readonly suffix: string;
  readonly level: string;
}): ReactNode {
  return (
    <div className="metric-card" data-testid="m1-metric-card">
      <span className="section-label metric-label">
        {title}
        {' '}
        <strong className="metric-value ao-num">{score === null ? '—' : String(score)}</strong>
        {score === null ? '' : ' 分'}
      </span>
      <div className="metric-level">{level}</div>
      <div className="muted-text">{suffix}</div>
    </div>
  );
}

const RADAR_AXES: readonly { readonly key: 'P3' | 'L1' | 'L3' | 'S1' | 'S2'; readonly label: string }[] = [
  { key: 'P3', label: '消费力' },
  { key: 'L1', label: '重颜值' },
  { key: 'L3', label: '爱尝鲜' },
  { key: 'S1', label: '爱领券' },
  { key: 'S2', label: '易犹豫' },
];

function pointAt(index: number, radius: number): { readonly x: number; readonly y: number } {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / RADAR_AXES.length;
  return { x: 100 + radius * Math.cos(angle), y: 100 + radius * Math.sin(angle) };
}

function polygonAt(radius: number): string {
  return RADAR_AXES
    .map((_, index) => {
      const point = pointAt(index, radius);
      return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
    })
    .join(' ');
}

export function RadarChart({
  series,
}: {
  readonly series: readonly {
    readonly id: string;
    readonly name: string;
    readonly values: readonly (number | null)[];
  }[];
}): ReactNode {
  return (
    <div className="radar-wrap" data-testid="m1-radar">
      <svg
        className="radar-svg"
        viewBox="-20 -20 240 240"
        role="img"
        aria-label="客群偏好五维雷达图"
        preserveAspectRatio="xMidYMid meet"
      >
        {[27, 54, 81].map((radius) => (
          <polygon key={radius} className="radar-ring" points={polygonAt(radius)} />
        ))}
        {RADAR_AXES.map((axis, index) => {
          const outer = pointAt(index, 81);
          return (
            <line
              key={axis.key}
              className="radar-spoke"
              x1="100"
              y1="100"
              x2={outer.x}
              y2={outer.y}
            />
          );
        })}
        {series.map((entry, index) => {
          const points = entry.values
            .map((value, axis) => {
              const point = pointAt(axis, ((value ?? 0) / 100) * 81);
              return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
            })
            .join(' ');
          return <polygon key={entry.id} className={`radar-series is-${String(index % 3)}`} points={points} />;
        })}
        {RADAR_AXES.map((axis, index) => {
          const point = pointAt(index, 94);
          return (
            <text
              key={axis.label}
              className="radar-svg-axis"
              x={point.x}
              y={point.y}
              textAnchor="middle"
              dominantBaseline="middle"
            >
              {axis.label}
            </text>
          );
        })}
      </svg>
      <div className="radar-legend">
        {series.map((entry, index) => (
          <span key={entry.id} className="radar-legend-item">
            <span className={`radar-dot is-${String(index % 3)}`} aria-hidden="true" />
            {entry.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export interface QuadrantPoint {
  readonly id: string;
  readonly title: string;
  readonly sub: string;
  readonly M: number;
  readonly A: number;
  readonly quad: Quadrant;
}

export function QuadrantMap({
  points,
  selectedId,
  onSelect,
}: {
  readonly points: readonly QuadrantPoint[];
  readonly selectedId: string;
  readonly onSelect: (id: string) => void;
}): ReactNode {
  return (
    <div className="quad-wrap">
      <div className="quad-map" role="group" aria-label="综合匹配度四象限图">
        <span className="quad-axis is-top">款式吸引力</span>
        <span className="quad-axis is-right">购买顺畅度</span>
        <span className="quad-line is-h" aria-hidden="true" />
        <span className="quad-line is-v" aria-hidden="true" />
        <span className="quad-label is-q1">优先主推</span>
        <span className="quad-label is-q2">补评价与券</span>
        <span className="quad-label is-q3">需换卖点</span>
        <span className="quad-label is-q4">不建议推</span>
        {points.map((point) => {
          const active = point.id === selectedId;
          return (
            <button
              key={point.id}
              type="button"
              className={`quad-dot is-${point.quad.toLowerCase()} ${active ? 'is-active' : ''}`}
              style={{ left: `${String(point.A)}%`, top: `${String(100 - point.M)}%` }}
              aria-label={`${point.title} 吸引力 ${String(point.M)} 顺畅度 ${String(point.A)} ${quadMeta(point.quad).label}`}
              aria-pressed={active}
              onClick={() => onSelect(point.id)}
            />
          );
        })}
      </div>
    </div>
  );
}

export function QuadTag({ quad }: { readonly quad: Quadrant }): ReactNode {
  const meta = quadMeta(quad);
  return <span className={`quad-tag is-${quad.toLowerCase()} ${meta.tone}`}>{meta.label}</span>;
}

export function QuadrantBadge({ quad }: { readonly quad: Quadrant }): ReactNode {
  const meta = quadMeta(quad);
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function DataTable({
  head,
  children,
  minWidth = 560,
}: {
  readonly head: readonly string[];
  readonly children: ReactNode;
  readonly minWidth?: number;
}): ReactNode {
  return (
    <div className="table-scroll">
      <table className="data-table" style={{ minWidth: `${String(minWidth)}px` }}>
        <thead>
          <tr>
            {head.map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function EvidenceFold({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode {
  return <Fold label={label}>{children}</Fold>;
}
