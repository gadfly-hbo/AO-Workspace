/**
 * M5 执行待办与工单：渠道脚本排布、上市前背书前置校验、7.0 折底价红线与签发脚本工单。
 * 写操作只经经典动作 classic.m5.issue；签发结果从 Host 工具回执与共享台账回读。
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  CHANNELS,
  DKA_CROWD_DRAFTS,
  ENTITIES,
  SKUS,
  SYNTHETIC_IDENTITIES,
  benefitOfCrowd,
  channelById,
  entityById,
  skuById,
} from '@/lib/fixtures';
import { Badge, Fold } from '@/components/ui';
import { classicPending, e0StateOf, workOrdersOf } from '@/lib/classic-derive';
import type { ClassicPageProps } from '@/components/classic/shared';

type SlotKey = 'F' | 'A' | 'B' | 'E' | 'P';

const SLOT_NAME: Readonly<Record<SlotKey, string>> = {
  F: '面料工艺',
  A: '对比优势',
  B: '买家利益',
  E: '信任背书',
  P: '优惠券',
};

function slotOrderOf(channelId: string, entityS2: number | null): readonly SlotKey[] {
  if (channelId === 'douyin_short_video') return ['B', 'E', 'F', 'A', 'P'];
  if (channelId === 'douyin_live') return ['B', 'E', 'P', 'F', 'A'];
  if (channelId === 'tmall_jd_pdp') {
    return (entityS2 ?? 60) >= 60 ? ['E', 'F', 'A', 'B', 'P'] : ['F', 'A', 'B', 'E', 'P'];
  }
  if (channelId === 'private_domain_1v1') return ['B', 'A', 'E', 'P', 'F'];
  return ['B', 'F', 'A', 'E', 'P'];
}

export function M5Workorder({ state, onPatch, onAction, onJump }: ClassicPageProps): ReactNode {
  const classic = state.classic;
  const sku = skuById(classic.m5SkuId);
  const entity = entityById(classic.m5EntityId);
  const channel = channelById(classic.m5Channel);
  const drafts = DKA_CROWD_DRAFTS[classic.m5Crowd] ?? DKA_CROWD_DRAFTS['备婚孕产·中腰'] ?? [];
  const benefit = benefitOfCrowd(classic.m5Crowd);
  const productId = sku.host.m5ProductId;
  const mapped = productId !== null;
  const e0 = e0StateOf(state, productId);
  const hasE1 = sku.e1Count >= 30;
  const e0Pending = !hasE1 && e0.status !== 'approved';
  const entityS2 = entity.scores.main.S2;
  const slotOrder = slotOrderOf(channel.id, entityS2);
  const isNewFloorRule = !sku.isLaunched || sku.daysOnShelf < 14;

  const [discountDraft, setDiscountDraft] = useState(String(classic.m5Discount));
  const discount = Number.parseFloat(discountDraft);
  const discountValid = Number.isFinite(discount);
  const discountInvalid = isNewFloorRule && (!discountValid || discount < 7);
  const floorPrice = Math.round(sku.tagPrice * ((discountValid ? discount : 7) / 10));

  const issuePending = classicPending(state, 'classic.m5.issue');
  const orders = workOrdersOf(state);
  const blocked = e0Pending || discountInvalid || classic.m5MultiCrowds.length === 0 || !mapped;

  const updateDiscount = (raw: string): void => {
    setDiscountDraft(raw);
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed)) onPatch({ m5Discount: parsed });
  };

  const issue = (): void => {
    if (blocked || !discountValid) return;
    onAction({
      kind: 'classic.m5.issue',
      skuId: sku.id,
      entityId: entity.id,
      channel: channel.id,
      discount,
      crowd: classic.m5Crowd,
      benefitId: benefit.benefitId,
      benefitText: drafts[classic.m5DraftIdx] ?? benefit.templates[0] ?? '',
      operatorId: SYNTHETIC_IDENTITIES.operator,
    });
  };

  const orderHint =
    channel.id === 'tmall_jd_pdp' && (entityS2 ?? 0) >= 60
      ? `好评背书前置（${entity.name.replace('森马', '')}犹豫度偏高）→ 面料工艺 → 对比优势 → 买家利益 → 优惠券`
      : channel.plainOrder;

  const slots: ReactNode[] = slotOrder.map((key, index) => {
    const seq = index + 1;
    if (key === 'B') {
      return (
        <div className="surface-block stack-md" key={`slot-${key}`}>
          <div className="flex-between">
            <div>
              <span className="section-label">#{String(seq)} · 买家利益话术</span>
              <h3 className="entity-title">为「{classic.m5Crowd}」准备的 {String(drafts.length)} 套话术</h3>
            </div>
          </div>
          <div className="stack-sm">
            {drafts.map((text, draftIndex) => (
              <label key={text} className={`draft-option ${classic.m5DraftIdx === draftIndex ? 'is-active' : ''}`}>
                <input
                  type="radio"
                  name="m5-b-draft"
                  value={String(draftIndex)}
                  checked={classic.m5DraftIdx === draftIndex}
                  onChange={() => onPatch({ m5DraftIdx: draftIndex })}
                />
                <span>
                  <strong>话术 {String(draftIndex + 1)}：</strong>
                  {text}
                </span>
              </label>
            ))}
          </div>
          <div className="compare-block">
            <span className="field-label">一拍多用 · 同步适配客群勾选</span>
            <div className="flex-row">
              {Object.keys(DKA_CROWD_DRAFTS).map((crowd) => {
                const checked = classic.m5MultiCrowds.includes(crowd);
                return (
                  <label key={crowd} className="check-chip">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        onPatch({
                          m5MultiCrowds: checked
                            ? classic.m5MultiCrowds.filter((entry) => entry !== crowd)
                            : [...classic.m5MultiCrowds, crowd],
                        })
                      }
                    />
                    <span>{crowd}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      );
    }
    if (key === 'E') {
      return (
        <div className="surface-block stack-sm" key={`slot-${key}`}>
          <div className="flex-between">
            <span className="section-label">
              #{String(seq)} · {hasE1 ? '买家好评证据' : '上市前背书'}
            </span>
            <Badge tone={hasE1 || !e0Pending ? 'ok' : 'neutral'}>
              {hasE1 ? `买家好评 (${String(sku.e1Count)}条)` : e0Pending ? '待审批' : '已生效'}
            </Badge>
          </div>
          {e0Pending ? (
            <div className="alert-box alert-err" data-testid="m5-e0-alert" role="alert">
              <div className="flex-between">
                <span>上市前背书未审批，暂不能签发工单</span>
                <button
                  type="button"
                  className="ao-btn ao-btn-danger ao-btn-sm"
                  onClick={() => {
                    onPatch({ m2SkuId: sku.id });
                    onJump('m2');
                  }}
                >
                  去审批
                </button>
              </div>
            </div>
          ) : null}
          {hasE1 ? (
            <p className="body-text">
              买家真实高频好评：
              {sku.e1Highlights.map((item) => `「${item.word} (${String(item.count)}次)」`).join('、') || '买家好评汇总'}。
            </p>
          ) : (
            <div className="surface-white stack-sm body-text">
              <div>
                <strong>面料与保暖依据：</strong>
                {sku.e0DraftDefault?.physical_inference ?? '暂无草案'}
              </div>
              <div>
                <strong>主播演示清单：</strong>
                {sku.e0DraftDefault?.live_demo_checklist.join('；') ?? '按审批通过的现场演示执行。'}
              </div>
            </div>
          )}
        </div>
      );
    }
    if (key === 'P') {
      return (
        <div className="surface-block stack-sm" key={`slot-${key}`}>
          <div className="flex-between">
            <span className="section-label">#{String(seq)} · 促销折扣与 7.0 折底价校验</span>
            <Badge tone={discountInvalid ? 'err' : 'ok'}>
              {discountValid ? String(discount) : '—'}折 · ¥{String(floorPrice)}
            </Badge>
          </div>
          <div>
            <label htmlFor="m5-discount" className="field-label">
              执行折扣（折） · 折后价：<strong className="ao-num">¥{String(floorPrice)}</strong>
            </label>
            <div className="flex-row">
              <input
                id="m5-discount-range"
                type="range"
                min="5"
                max="10"
                step="0.1"
                value={discountValid ? discount : 7.5}
                aria-label="折扣滑块"
                onChange={(event) => updateDiscount(event.target.value)}
              />
              <input
                id="m5-discount"
                type="text"
                inputMode="decimal"
                className="field-input ao-num discount-input"
                value={discountDraft}
                aria-invalid={discountInvalid}
                onChange={(event) => updateDiscount(event.target.value)}
              />
            </div>
            <div className="muted-text">
              {isNewFloorRule
                ? '新品/上新期 (<14天)：暂缺成本倍率，按 7.0 折底价红线兜底'
                : `成熟款毛利率 ${String(sku.marginRate ?? 0)}%，建议折扣 ≥ 7.0 折`}
            </div>
            <div
              id="m5-discount-error"
              className="field-error"
              data-testid="m5-discount-error"
              role={discountInvalid ? 'alert' : undefined}
            >
              {discountInvalid ? '新品折扣不能低于 7.0 折底价红线，请调至 ≥ 7.0 折' : ''}
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="surface-block" key={`slot-${key}`}>
        <div className="flex-between">
          <span className="section-label">
            #{String(seq)} · {key === 'F' ? '面料工艺' : '对比优势'}
          </span>
          <Badge tone="neutral">系统锁定</Badge>
        </div>
        <p className="body-text">{key === 'F' ? sku.fAttr : sku.aClaim}</p>
      </div>
    );
  });

  return (
    <div className="stack-md">
      <div className="module-head">
        <div>
          <h2 className="module-title">执行待办与工单</h2>
          <p className="muted-text">按渠道排布把买家利益放前，上市前背书与折扣红线全部通过后才能签发。</p>
        </div>
        <Badge tone="neutral">结构化脚本工单</Badge>
      </div>

      <div className="surface-block stack-md">
        <div className="grid-3">
          <div className="field-block">
            <label htmlFor="m5-sku" className="field-label">
              目标商品
            </label>
            <select
              id="m5-sku"
              className="field-select"
              value={sku.id}
              onChange={(event) => onPatch({ m5SkuId: event.target.value })}
            >
              {SKUS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.id} · {item.name}（¥{String(item.tagPrice)}）
                </option>
              ))}
            </select>
          </div>
          <div className="field-block">
            <label htmlFor="m5-entity" className="field-label">
              触达店铺 / 账号（影响好评展示位置）
            </label>
            <select
              id="m5-entity"
              className="field-select"
              value={entity.id}
              onChange={(event) => onPatch({ m5EntityId: event.target.value })}
            >
              {ENTITIES.filter((item) => item.grade !== 'unsupported').map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}（犹豫度 {item.scores.main.S2 === null ? '仅单平台' : String(item.scores.main.S2)}）
                </option>
              ))}
            </select>
          </div>
          <div className="field-block">
            <label htmlFor="m5-crowd" className="field-label">
              主讲客群视角
            </label>
            <select
              id="m5-crowd"
              className="field-select"
              value={classic.m5Crowd}
              onChange={(event) => onPatch({ m5Crowd: event.target.value })}
            >
              {Object.keys(DKA_CROWD_DRAFTS).map((crowd) => (
                <option key={crowd} value={crowd}>
                  {crowd}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <span className="field-label">5 渠道脚本排布切换</span>
          <div className="tablist" role="tablist" aria-label="五渠道切换">
            {CHANNELS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={item.id === channel.id}
                onClick={() => onPatch({ m5Channel: item.id })}
              >
                {item.shortName}
              </button>
            ))}
          </div>
          <div className="alert-box alert-neutral channel-hint">
            <strong>当前排布顺序：</strong>
            {orderHint} · {channel.focus}
          </div>
        </div>
      </div>

      <div className="classic-split-right">
        <div className="stack-md">{slots}</div>

        <div className="surface-block stack-md">
          <div>
            <span className="section-label">签发前检查</span>
            <h3 className="entity-title">签发脚本工单</h3>
          </div>

          <div className="surface-white stack-sm body-text">
            <div>
              <strong>内容顺序：</strong>
              {slotOrder.map((key) => SLOT_NAME[key]).join(' → ')}
            </div>
            <div>
              <strong>同步适配客群 ({String(classic.m5MultiCrowds.length)} 个)：</strong>
            </div>
            <ul className="plain-list">
              {classic.m5MultiCrowds.length === 0 ? (
                <li>请至少勾选 1 个目标客群</li>
              ) : (
                classic.m5MultiCrowds.map((crowd) => (
                  <li key={crowd}>
                    <strong>{crowd}：</strong>
                    {(DKA_CROWD_DRAFTS[crowd] ?? [])[0] ?? ''}
                  </li>
                ))
              )}
            </ul>
          </div>

          {blocked ? (
            <div className="alert-box alert-err" role="alert">
              {e0Pending ? <div>上市前背书未审批，暂不能签发工单</div> : null}
              {discountInvalid ? <div>新品折扣不能低于 7.0 折底价红线，请调至 ≥ 7.0 折</div> : null}
              {classic.m5MultiCrowds.length === 0 ? <div>请至少勾选 1 个目标客群</div> : null}
              {mapped ? null : <div>该款式未接入系统工单对象，暂不能签发。</div>}
            </div>
          ) : (
            <div className="alert-box alert-ok">背书与折扣校验通过，可签发脚本工单。</div>
          )}

          <button
            type="button"
            className="ao-btn ao-btn-primary ao-btn-sm"
            disabled={blocked || issuePending}
            onClick={issue}
          >
            签发工单
          </button>

          <Fold label="查看专业规则（FABE 渠道顺序编码）">
            <div className="muted-text">
              渠道编码：<code className="code-tag">{channel.id}</code> · 顺序：
              <code className="code-tag">{slotOrder.join(' → ')}</code>
            </div>
          </Fold>
        </div>
      </div>

      <div className="section-divider">
        <Fold label={`已签发脚本工单台账（${String(orders.length)} 份）`}>
          {orders.length === 0 ? (
            <p className="muted-text">暂无已签发工单。签发成功后由系统回读工单编号。</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table" style={{ minWidth: '640px' }}>
                <thead>
                  <tr>
                    <th scope="col">工单编号</th>
                    <th scope="col">款号</th>
                    <th scope="col">渠道</th>
                    <th scope="col">适配客群</th>
                    <th scope="col">背书来源</th>
                    <th scope="col">折扣</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.code}>
                      <td>
                        <code className="code-tag ao-num">{order.code}</code>
                      </td>
                      <td>
                        <strong>{order.skuId}</strong>
                      </td>
                      <td>{order.channel}</td>
                      <td>{order.crowd}</td>
                      <td>
                        <Badge tone="ok">{order.evidence}</Badge>
                      </td>
                      <td className="ao-num">{order.discount}</td>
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