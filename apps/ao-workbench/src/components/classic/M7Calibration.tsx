/**
 * M7 匹配准确度校准：路径 A 新品分货预测、路径 B 跨店调拨审计、双轨偏差校准。
 * 路径 A 为只读推理（外部模型 Fail-Closed 时显式展示限制）；路径 B 采纳/驳回经经典动作落 Host 台账。
 */
import type { ReactNode } from 'react';
import {
  SKUS,
  SYNTHETIC_IDENTITIES,
  dualTrackMetrics,
  entityById,
  type SkuFixture,
} from '@/lib/fixtures';
import { Badge, Fold } from '@/components/ui';
import {
  classicPending,
  predictFailureOf,
  transferDecisionOf,
  type TransferDecisionView,
} from '@/lib/classic-derive';
import type { ClassicPageProps } from '@/components/classic/shared';

export function M7Calibration({ state, onPatch, onAction }: ClassicPageProps): ReactNode {
  const tab = state.classic.m7Tab;
  return (
    <div className="stack-md">
      <div className="module-head">
        <div>
          <h2 className="module-title">匹配准确度校准</h2>
          <p className="muted-text">
            上新前先按外部预测模型分货，上市后用真实买家核对偏差；跨店调拨采纳与驳回都是终态。
          </p>
        </div>
        <div className="tablist" role="tablist" aria-label="准确度与调拨子工作流">
          {(
            [
              ['pathA', '新品分货'],
              ['pathB', '调拨审计'],
              ['dual', '准确度校准'],
            ] as const
          ).map(([id, label]) => (
            <span key={id} data-testid={`m7-tab-${id}`} className="tab-slot">
              <button
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={tab === id}
                onClick={() => onPatch({ m7Tab: id })}
              >
                {label}
              </button>
            </span>
          ))}
        </div>
      </div>

      {tab === 'pathA' ? (
        <PathA state={state} onPatch={onPatch} onAction={onAction} />
      ) : tab === 'pathB' ? (
        <PathB state={state} onPatch={onPatch} onAction={onAction} />
      ) : (
        <Dual state={state} onPatch={onPatch} />
      )}
    </div>
  );
}

function PathA({ state, onPatch, onAction }: Pick<ClassicPageProps, 'state' | 'onPatch' | 'onAction'>): ReactNode {
  const unlaunched = SKUS.filter((item) => !item.isLaunched);
  const sku = unlaunched.find((item) => item.id === state.classic.m7PathASkuId) ?? unlaunched[0];
  if (sku === undefined) return null;
  const mapped = sku.host.m7PredictProductId !== null;
  const pending = classicPending(state, 'classic.m7.predict');
  const failure = predictFailureOf(state);
  const sample = sku.predProfile;

  const note =
    failure !== null
      ? `${failure.errorCode === 'M7_EXTERNAL_MODEL_UNAVAILABLE' ? '外部预测模型未接入' : '预测暂不可用'}。以下分货排序与预测客群取自冻结 Demo 的合成样例，仅用于核对交互，不代表真实推理结果。`
      : '点击「推理」后由外部预测模型返回预测客群与新品首发分货建议（只读推理，不影响上游数据）。';

  return (
    <div className="stack-md">
      <div className="alert-box alert-neutral">
        根据外部客群预测模型推理新品首发分货建议（只读推理，不影响上游数据）。
      </div>

      <div className="surface-block flex-between">
        <div className="field-block">
          <label htmlFor="m7-a-sku" className="field-label">
            选择待上新商品
          </label>
          <select
            id="m7-a-sku"
            className="field-select"
            value={sku.id}
            onChange={(event) => onPatch({ m7PathASkuId: event.target.value })}
          >
            {unlaunched.map((item) => (
              <option key={item.id} value={item.id}>
                {item.id} · {item.name}（¥{String(item.tagPrice)}）
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="ao-btn ao-btn-primary ao-btn-sm"
          disabled={!mapped || pending}
          onClick={() => onAction({ kind: 'classic.m7.predict', skuId: sku.id })}
        >
          推理
        </button>
      </div>

      <div className="alert-box alert-neutral" data-testid="m7-predict-note" role="status">
        {note}
      </div>

      {mapped ? null : (
        <div className="alert-box alert-err">
          该款式未接入系统预测对象，暂不能调用外部预测模型；请选择 D01 演练或先补齐产品映射。
        </div>
      )}

      {sample === null ? null : (
        <div className="classic-split-left">
          <div className="surface-block stack-md">
            <span className="section-label">预测目标客群（合成样例）</span>
            <div className="surface-white body-text">{sample.plsSummary}</div>
            <ul className="plain-list">
              {sample.topTags.map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
            <div className="muted-text">
              预测引擎：<code className="code-tag">{sku.predModelId ?? '未接入'}</code>
            </div>
          </div>

          <div className="surface-block stack-md">
            <div className="flex-between">
              <div>
                <span className="section-label">新品首发分货建议（合成样例）</span>
                <h3 className="entity-title">按客群匹配度从高到低排序</h3>
              </div>
              <Badge tone="neutral">{mapped ? '只读建议' : '未接入'}</Badge>
            </div>
            <div className="table-scroll">
              <table className="data-table" style={{ minWidth: '620px' }} data-testid="m7-alloc-table">
                <thead>
                  <tr>
                    <th scope="col">店铺 / 账号</th>
                    <th scope="col">匹配度</th>
                    <th scope="col">建议件数</th>
                    <th scope="col">优先级</th>
                    <th scope="col">推荐理由</th>
                  </tr>
                </thead>
                <tbody>
                  {sample.channelScores.map((score) => {
                    const target = entityById(score.entityId);
                    return (
                      <tr key={score.entityId}>
                        <td>
                          <strong>{target.name}</strong>
                        </td>
                        <td className="ao-num">
                          <strong>{score.score === 0 ? '异常' : String(score.score)}</strong>
                        </td>
                        <td className="ao-num">{String(score.recQty)} 件</td>
                        <td>
                          <Badge
                            tone={
                              score.score >= 80 ? 'ok' : score.score > 0 ? 'neutral' : 'err'
                            }
                          >
                            {score.priority}
                          </Badge>
                        </td>
                        <td className="muted-text">{score.reason}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PathB({ state, onPatch, onAction }: Pick<ClassicPageProps, 'state' | 'onPatch' | 'onAction'>): ReactNode {
  const launched = SKUS.filter((item) => item.isLaunched);
  const sku = launched.find((item) => item.id === state.classic.m7PathBSkuId) ?? launched[0];
  if (sku === undefined) return null;
  const uvPassed = sku.uv >= 2000;
  const plan = sku.transferPlan;
  const decision = transferDecisionOf(state);
  const mapped = sku.host.m7AuditProductId !== null;
  const adoptPending = classicPending(state, 'classic.m7.transferAdopt');
  const rejectPending = classicPending(state, 'classic.m7.transferReject');
  const ledgerRows = state.ledger.filter((entry) => entry.table === 'ao_transfer_allocation_ledger');

  return (
    <div className="stack-md">
      <div className="surface-block flex-between">
        <div className="field-block">
          <label htmlFor="m7-b-sku" className="field-label">
            在售审计商品（开启条件：累计购买人数 ≥ 2,000 人）
          </label>
          <select
            id="m7-b-sku"
            className="field-select"
            value={sku.id}
            onChange={(event) => onPatch({ m7PathBSkuId: event.target.value })}
          >
            {launched.map((item) => (
              <option key={item.id} value={item.id}>
                {item.id} · {item.name}（{item.uv.toLocaleString('zh-CN')} 人 ·{' '}
                {item.uv >= 2000 ? '已达标' : '样本不足'}）
              </option>
            ))}
          </select>
        </div>
        <Badge tone={uvPassed ? 'ok' : 'neutral'}>
          购买人数 {sku.uv.toLocaleString('zh-CN')}/2,000{uvPassed ? '（达标）' : '（不足）'}
        </Badge>
      </div>

      {uvPassed ? null : (
        <div className="surface-block is-greyed stack-md" role="status">
          <div className="alert-box alert-neutral">
            近 30 天购买人数不足 2,000 人（当前 {sku.uv.toLocaleString('zh-CN')} 人），暂不能生成实证版跨店调拨建议。
          </div>
          <div className="flex-row">
            <button type="button" className="ao-btn ao-btn-primary ao-btn-sm" disabled>
              采纳
            </button>
            <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" disabled>
              驳回
            </button>
          </div>
        </div>
      )}

      {uvPassed ? (
        <div className="surface-block stack-md" data-testid="m7-plan">
          <div className="flex-between">
            <div>
              <span className="section-label">跨店调拨建议</span>
              <h3 className="entity-title">
                {sku.id} · {sku.name} 匹配审计
              </h3>
            </div>
            <Badge tone="ok">{sku.uv.toLocaleString('zh-CN')} 位真实买家</Badge>
          </div>

          {plan === null ? (
            <div className="alert-box alert-ok">当前各渠道匹配度均处于健康区间，暂无需要跨店调拨的库存。</div>
          ) : (
            <div className="grid-3">
              <div className="alert-box alert-err">
                <span className="section-label">调出门店（库存积压）</span>
                <strong className="entity-title">{entityById(plan.fromEntityId).name}</strong>
                <div className="muted-text ao-num">
                  匹配度 {String(plan.fromMatch)} · 库存 {String(plan.fromStock)} 件
                </div>
              </div>
              <div className="alert-box alert-ok">
                <span className="section-label">调入门店（高匹配）</span>
                <strong className="entity-title">{entityById(plan.toEntityId).name}</strong>
                <div className="muted-text ao-num">
                  匹配度 {String(plan.toMatch)} · 建议调拨 {String(plan.suggestQty)} 件
                </div>
              </div>
              <div className="surface-white stack-sm">
                <p className="body-text">{plan.reason}</p>
                {decision === null ? (
                  <div className="flex-row">
                    <button
                      type="button"
                      className="ao-btn ao-btn-primary ao-btn-sm"
                      disabled={!mapped || adoptPending || rejectPending}
                      onClick={() =>
                        onAction({
                          kind: 'classic.m7.transferAdopt',
                          skuId: sku.id,
                          decidedBy: SYNTHETIC_IDENTITIES.decidedBy,
                        })
                      }
                    >
                      采纳
                    </button>
                    <button
                      type="button"
                      className="ao-btn ao-btn-danger ao-btn-sm"
                      disabled={!mapped || adoptPending || rejectPending}
                      onClick={() =>
                        onAction({
                          kind: 'classic.m7.transferReject',
                          skuId: sku.id,
                          decidedBy: SYNTHETIC_IDENTITIES.decidedBy,
                        })
                      }
                    >
                      驳回
                    </button>
                  </div>
                ) : (
                  <div className="flex-row">
                    <DecisionBadge decision={decision} />
                    <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" disabled>
                      已处理
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {mapped ? null : (
            <div className="alert-box alert-neutral">
              该款式未接入系统调拨审计对象，只读展示合成建议，暂不能采纳或驳回。
            </div>
          )}
        </div>
      ) : null}

      <div className="section-divider">
        <Fold label={`跨店调拨流转台账（${String(ledgerRows.length)} 条）`}>
          {ledgerRows.length === 0 ? (
            <p className="muted-text">暂无调拨流转记录。采纳或驳回后由系统写入台账。</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table" style={{ minWidth: '620px' }}>
                <thead>
                  <tr>
                    <th scope="col">台账编号</th>
                    <th scope="col">时间</th>
                    <th scope="col">动作</th>
                    <th scope="col">摘要</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerRows.map((row) => (
                    <tr key={row.key}>
                      <td>
                        <code className="code-tag ao-num">{row.recordId}</code>
                      </td>
                      <td className="muted-text ao-num">{row.time}</td>
                      <td>{row.action}</td>
                      <td className="muted-text">{row.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Fold>
      </div>
    </div>
  );
}

function DecisionBadge({ decision }: { readonly decision: TransferDecisionView }): ReactNode {
  const label = decision.status === 'adopted' ? '已采纳' : '已驳回';
  return (
    <Badge tone={decision.status === 'adopted' ? 'ok' : 'err'}>
      {label}
      {decision.ledgerId === null ? '' : ` · ${decision.ledgerId}`}
    </Badge>
  );
}

function Dual({ state, onPatch }: Pick<ClassicPageProps, 'state' | 'onPatch'>): ReactNode {
  const dualSkus = SKUS.filter((item) => item.dualTrack !== null);
  const sku: SkuFixture | undefined =
    dualSkus.find((item) => item.id === state.classic.m7DualSkuId) ?? dualSkus[0];
  if (sku === undefined) return null;
  const track = sku.dualTrack;
  if (track === null) return null;
  const metrics = dualTrackMetrics(sku);

  return (
    <div className="stack-md">
      <div className="alert-box alert-neutral">
        购买人数满 2,000 人（当前 {sku.uv.toLocaleString('zh-CN')} 人）后，系统将上新前预测客群与上市后真实买家独立留存对比，
        用于持续校准推荐准确度。
      </div>

      <div className="surface-block flex-between">
        <div className="field-block">
          <label htmlFor="m7-dual-sku" className="field-label">
            双轨对照商品（开启条件：累计购买人数 ≥ 2,000 人且已留存上新前预测）
          </label>
          <select
            id="m7-dual-sku"
            className="field-select"
            value={sku.id}
            onChange={(event) => onPatch({ m7DualSkuId: event.target.value })}
          >
            {dualSkus.map((item) => (
              <option key={item.id} value={item.id}>
                {item.id} · {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex-row">
          <Badge tone="ok">评分偏差率 {metrics.maeDim} pp</Badge>
          <Badge tone="ok">推荐重合度 {metrics.topKOverlap}</Badge>
        </div>
      </div>

      <div className="grid-2">
        <div className="surface-block stack-sm">
          <div className="flex-between">
            <Badge tone="neutral">上新前预测</Badge>
            <span className="muted-text ao-num">{track.predDate}</span>
          </div>
          <h3 className="entity-title">上新前预测客群</h3>
          <ul className="plain-list">
            {track.predProfileTags.map((tag) => (
              <li key={tag}>{tag}</li>
            ))}
          </ul>
        </div>
        <div className="surface-block stack-sm">
          <div className="flex-between">
            <Badge tone="ok">上市后实证</Badge>
            <span className="muted-text ao-num">{track.obsDate}</span>
          </div>
          <h3 className="entity-title">上市后真实买家（{sku.uv.toLocaleString('zh-CN')} 人）</h3>
          <ul className="plain-list">
            {track.obsProfileTags.map((tag) => (
              <li key={tag}>{tag}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="section-divider stack-md">
        <span className="section-label">核心客群特征偏差对比</span>
        <div className="table-scroll">
          <table className="data-table" style={{ minWidth: '720px' }}>
            <thead>
              <tr>
                <th scope="col">客群维度</th>
                <th scope="col">上新前预测</th>
                <th scope="col">真实买家</th>
                <th scope="col">偏差</th>
                <th scope="col">原因解读</th>
              </tr>
            </thead>
            <tbody>
              {track.topTagDrifts.map((drift) => (
                <tr key={drift.dim}>
                  <td>
                    <strong>{drift.dim}</strong>
                  </td>
                  <td className="ao-num">{drift.pred}</td>
                  <td className="ao-num">
                    <strong>{drift.obs}</strong>
                  </td>
                  <td>
                    <Badge tone={drift.delta.startsWith('-') ? 'ok' : 'neutral'}>{drift.delta}</Badge>
                  </td>
                  <td className="muted-text">{drift.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="surface-block">
        <Fold label="查看专业模型评估口径（MAE_dim / TopK_Overlap / JS 散度）">
          <div className="stack-sm muted-text">
            <div>
              评分偏差率（MAE_dim）：<code className="code-tag ao-num">{metrics.maeDimNum.toFixed(2)}</code> pp
            </div>
            <div>
              推荐重合度（TopK_Overlap）：<code className="code-tag ao-num">{metrics.topKOverlap}</code>
            </div>
            <div>
              JS 散度：<code className="code-tag ao-num">{metrics.jsDivergence}</code>
            </div>
            <div>预测快照：{track.predDate} · 实证快照：{track.obsDate}</div>
          </div>
        </Fold>
      </div>
    </div>
  );
}
