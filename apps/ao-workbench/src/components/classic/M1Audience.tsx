/**
 * M1 客群画像：首屏白话画像、3 指标卡、3 栏人话标签、中文五维雷达与客群切换。
 * 专业口径与跨平台核验明细退居折叠区；异常实体在顶部红字阻断。
 */
import type { ReactNode } from 'react';
import { entityById, describeMetricLevel, type EntityFixture } from '@/lib/fixtures';
import { Badge, Fold } from '@/components/ui';
import {
  MetricCard,
  RadarChart,
  SelectRow,
  type ClassicPageProps,
} from '@/components/classic/shared';

const ENTITY_ORDER = ['SH-KM01', 'CA-DY01', 'SH-GZ02', 'SH-HD09', 'CA-DY99'] as const;

const AXIS_KEYS = ['P3', 'L1', 'L3', 'S1', 'S2'] as const;

function radarValues(entity: EntityFixture, mode: 'main' | 'seed'): readonly (number | null)[] {
  const scores = entity.scores[mode];
  return AXIS_KEYS.map((key) => scores[key]);
}

function isRadarCandidate(entity: EntityFixture): boolean {
  return entity.grade !== 'unsupported' && entity.scores.main.P3 !== null;
}

export function M1Audience({ state, onPatch, onJump }: ClassicPageProps): ReactNode {
  const entity = entityById(state.classic.entityId);
  const mode = state.classic.crowdMode;
  const scores = entity.scores[mode];
  const isProxy = entity.grade === 'proxy';
  const isUnsupported = entity.grade === 'unsupported';
  const compareEntities = state.classic.compareIds
    .map((id) => entityById(id))
    .filter(isRadarCandidate);
  const drawerGroups = Object.entries(entity.plainDrawers);

  const toggleCompare = (id: string): void => {
    const current = state.classic.compareIds;
    if (current.includes(id)) {
      if (current.length <= 1) return;
      onPatch({ compareIds: current.filter((entry) => entry !== id) });
      return;
    }
    if (current.length >= 3) return;
    onPatch({ compareIds: [...current, id] });
  };

  return (
    <div className="stack-md">
      <div className="module-head">
        <div>
          <h2 className="module-title">客群画像</h2>
          <p className="muted-text">先看人话画像，专业口径与核验明细在页面底部折叠。</p>
        </div>
        <div className="flex-row">
          {isUnsupported ? <span className="muted-text">数据异常阻断</span> : null}
          <button
            type="button"
            className="ao-btn ao-btn-primary ao-btn-sm"
            disabled={isUnsupported}
            onClick={() => onJump('m3')}
          >
            去选品
          </button>
        </div>
      </div>

      <div className="classic-split">
        <div className="surface-block stack-md">
          <div>
            <span className="section-label">店铺与账号列表（5 个）</span>
            <p className="muted-text">选择店铺或直播间查看客群画像。</p>
          </div>
          <div className="select-list">
            {ENTITY_ORDER.map((id) => {
              const option = entityById(id);
              return (
                <SelectRow
                  key={option.id}
                  active={option.id === entity.id}
                  ariaLabel={option.name}
                  onSelect={() => onPatch({ entityId: option.id })}
                >
                  <div className="flex-between">
                    <strong>{option.shortName}</strong>
                    <Badge tone={option.grade === 'full' ? 'ok' : option.grade === 'unsupported' ? 'err' : 'neutral'}>
                      {option.plainGrade}
                    </Badge>
                  </div>
                  <div className="flex-between muted-text">
                    <span>{option.typeLabel}</span>
                    <span className="ao-num">{option.plainSample}</span>
                  </div>
                </SelectRow>
              );
            })}
          </div>
          <div className="compare-block">
            <span className="section-label">画像对比勾选（1–3 个）</span>
            <div className="stack-sm">
              {ENTITY_ORDER.map((id) => {
                const option = entityById(id);
                return (
                  <label key={option.id} className="compare-row">
                    <input
                      type="checkbox"
                      checked={state.classic.compareIds.includes(option.id)}
                      disabled={option.grade === 'unsupported'}
                      onChange={() => toggleCompare(option.id)}
                    />
                    <span>{option.shortName}</span>
                    <span className="muted-text">{option.plainGrade}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="stack-md">
          <div className="surface-block stack-md">
            <div className="flex-between">
              <div>
                <h3 className="entity-title">{entity.name}</h3>
                <div className="muted-text">
                  {entity.typeLabel} · 覆盖客群 <span className="ao-num">{entity.plainSample}</span>
                </div>
              </div>
              <div className="tablist" role="tablist" aria-label="客群视角切换">
                <button
                  type="button"
                  role="tab"
                  className="tab-btn"
                  aria-selected={mode === 'main'}
                  onClick={() => onPatch({ crowdMode: 'main' })}
                >
                  全店客群
                </button>
                <button
                  type="button"
                  role="tab"
                  className="tab-btn"
                  aria-selected={mode === 'seed'}
                  onClick={() => onPatch({ crowdMode: 'seed' })}
                >
                  新品尝鲜客
                </button>
              </div>
            </div>

            {isUnsupported ? (
              <div className="alert-box alert-err" role="alert" data-testid="m1-unsupported-alert">
                该账号人群数据异常（可信度 12%），暂不支持直接选品，请先排查数据来源。
              </div>
            ) : null}
            {isProxy ? (
              <div className="alert-box alert-neutral" role="status">
                该门店只有京东单平台样本，跨平台综合分暂不展示，可参考下方客群速写与单平台分值。
              </div>
            ) : null}

            <div className="surface-white">
              <span className="section-label">{mode === 'seed' ? '新品尝鲜客速写' : '全店客群速写'}</span>
              <p className="summary-text">{entity.plainSummary[mode]}</p>
            </div>

            {isUnsupported ? (
              <div className="surface-white">
                <span className="section-label">跨平台综合分</span>
                <strong className="metric-value ao-num">暂不可用</strong>
                <div className="muted-text">4 项跨平台一致性校验全部超限，排查修复后自动恢复。</div>
              </div>
            ) : (
              <div className="grid-3">
                <MetricCard
                  title="消费力"
                  score={scores.P3}
                  suffix={metricSuffix(entity, mode)}
                  level={describeMetricLevel('P3', scores.P3, isProxy, scores.proxyJdRef?.P3)}
                />
                <MetricCard
                  title="优惠敏感度"
                  score={scores.S1}
                  suffix={metricSuffix(entity, mode)}
                  level={describeMetricLevel('S1', scores.S1, isProxy, scores.proxyJdRef?.S1)}
                />
                <MetricCard
                  title="下单犹豫度"
                  score={scores.S2}
                  suffix={metricSuffix(entity, mode)}
                  level={describeMetricLevel('S2', scores.S2, isProxy, scores.proxyJdRef?.S2)}
                />
              </div>
            )}

            <div className="grid-3">
              {drawerGroups.map(([group, items]) => (
                <div key={group} className="surface-white">
                  <span className="section-label">{group}</span>
                  <ul className="plain-list">
                    {items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          <div className="surface-block stack-md">
            <div>
              <span className="section-label">多店横向对比</span>
              <h3 className="entity-title">客群偏好五维雷达图</h3>
            </div>
            <div className="radar-block">
              <RadarChart
                series={compareEntities.map((entry) => ({
                  id: entry.id,
                  name: entry.shortName,
                  values: radarValues(entry, mode),
                }))}
              />
              <div className="table-scroll">
                <table className="data-table" style={{ minWidth: '440px' }}>
                  <thead>
                    <tr>
                      <th scope="col">店铺 / 账号</th>
                      <th scope="col">消费力档位</th>
                      <th scope="col">优惠敏感度</th>
                      <th scope="col">下单犹豫度</th>
                      <th scope="col">核心客群</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compareEntities.map((entry) => {
                      const entryScores = entry.scores[mode];
                      return (
                        <tr key={entry.id}>
                          <td>
                            <strong>{entry.shortName}</strong>
                          </td>
                          <td className="ao-num">{entryScores.P3 === null ? '—' : String(entryScores.P3)}</td>
                          <td className="ao-num">{entryScores.S1 === null ? '—' : String(entryScores.S1)}</td>
                          <td className="ao-num">{entryScores.S2 === null ? '—' : String(entryScores.S2)}</td>
                          <td className="muted-text">{entry.plainSummary[mode].slice(0, 18)}…</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="surface-block">
            <Fold
              label={
                entity.grade === 'full'
                  ? '查看数据可信度核验明细（跨平台一致性检查）'
                  : '查看数据异常原因（跨平台比对明细）'
              }
            >
              <div className="stack-md">
                <div className="flex-between">
                  <span className="muted-text">口径：行政省市重算 + 强交易覆盖静态属性</span>
                  <Badge tone={entity.grade === 'full' ? 'ok' : entity.grade === 'unsupported' ? 'err' : 'neutral'}>
                    {entity.gradeLabel}
                  </Badge>
                </div>
                {entity.grade === 'degraded' && entity.degradeReason !== null ? (
                  <div className="alert-box alert-neutral">{entity.degradeReason}</div>
                ) : null}
                <div className="surface-white">
                  <span className="section-label">专业口径 · 编码与原始指标</span>
                  <code className="code-tag">{entity.plsCode}</code>
                  <div className="muted-text">
                    实体编号：{entity.id} · {entity.plainConfidence}
                  </div>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">核验维度</th>
                        <th scope="col">权重</th>
                        <th scope="col">各平台实测差异</th>
                        <th scope="col">判定</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entity.checks.map((check) => (
                        <tr key={check.dim}>
                          <td>
                            <strong className="fw-medium">{check.dim}</strong>
                          </td>
                          <td className="ao-num">{check.weight}</td>
                          <td className="muted-text">{check.detail}</td>
                          <td>
                            <Badge tone={check.tone}>{check.status}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="surface-white">
                  <span className="section-label">破冰种子水位</span>
                  <p className="muted-text">{entity.seedNote}</p>
                </div>
                {(['P', 'L', 'S'] as const).map((group) => (
                  <div key={group} className="surface-white">
                    <span className="section-label">{group} 专业编码</span>
                    <ul className="plain-list">
                      {entity.drawers[group].map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Fold>
          </div>
        </div>
      </div>
    </div>
  );
}

function metricSuffix(entity: EntityFixture, mode: 'main' | 'seed'): string {
  if (entity.grade === 'proxy') return '仅单平台参考，暂不出具跨平台综合分';
  return mode === 'seed' ? '新品尝鲜客口径' : '跨平台融合口径';
}