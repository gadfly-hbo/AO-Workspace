/** 运营白话终文：只使用真实工具结果中的经营信息，不向前台泄露技术错误码。 */
function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function dataOf(entry) {
  const data = record(entry?.data);
  return data ?? {};
}

export function finalText(scenarioId, results) {
  if (scenarioId === 's1') {
    const gates = results
      .filter((entry) => entry.tool === 'ao_check_audience_and_pls')
      .map((entry) => dataOf(entry).gate_status)
      .filter((value) => typeof value === 'string');
    const usable = gates.filter((value) => value === 'full').length;
    const proxy = gates.filter((value) => value === 'proxy').length;
    const blocked = gates.filter((value) => value === 'unsupported').length;
    return `已完成客群体检：${String(usable)} 家门店画像完整可直接选品；${String(proxy)} 个账号只有单平台样本，仅提供参考画像、不出跨平台综合分；${String(blocked)} 家门店因跨平台数据冲突暂不支持直接选品。详细口径与溯源已记录在右侧轨迹。`;
  }
  if (scenarioId === 's2') {
    const draft = results.find((entry) => entry.tool === 'ao_draft_and_approve_e0');
    const published = dataOf(draft).fabrication_check_passed === true;
    return `上市前背书草案已生成${published ? '，反编造校验通过' : ''}，当前为待审批草稿。请在卡片核对面料推理、延续款证据与主播演示清单后批准；批准后系统会核验折扣底价，并自动签发抖音直播间脚本工单。`;
  }
  if (scenarioId === 's3') {
    const map = results.find((entry) => entry.tool === 'ao_eval_map_and_push');
    const data = dataOf(map);
    const m = typeof data.m_score === 'number' ? String(data.m_score) : '待补充';
    const a = typeof data.a_score === 'number' ? String(data.a_score) : '待补充';
    return `该款与昆明南屏街店匹配度偏低（款式吸引力 ${m} / 购买顺畅度 ${a}），已拦截推送。如确需主推，请在卡片填写不少于 10 字的特批理由并留痕，系统才会放行。`;
  }
  if (scenarioId === 's4') {
    const plan = results.find((entry) => entry.tool === 'ao_optimize_assortment');
    const data = dataOf(plan);
    const selected = typeof data.selected_count === 'number' ? String(data.selected_count) : '待补充';
    const lights = record(data.risk_lights) ?? {};
    const risks = [
      lights.q4_overflow === true ? '红区错配' : '',
      lights.zero_review_overflow === true ? '零评价' : '',
      lights.size_shortage_detected === true ? '断码' : '',
    ].filter((value) => value !== '');
    return `昆明店 25 坑位排品方案已生成：当前入选 ${selected} 款${risks.length === 0 ? '，结构红灯均未触发' : `，${risks.join(' / ')}风险已在卡片标出`}。可选择自动踢出补位，或保留现盘观察。`;
  }
  if (scenarioId === 's5') {
    const audits = results.filter((entry) => entry.tool === 'ao_audit_channel_transfer_and_eval');
    const low = audits.find((entry) => dataOf(entry).current_uv !== undefined);
    const ok = audits.find((entry) => typeof dataOf(entry).buyer_uv === 'number');
    const lowUv = dataOf(low).current_uv;
    const buyerUv = dataOf(ok).buyer_uv;
    const suggestions = Array.isArray(dataOf(ok).transfer_suggestions)
      ? dataOf(ok).transfer_suggestions.length
      : 0;
    const lowText = typeof lowUv === 'number' ? `${lowUv.toLocaleString('zh-CN')} 人` : '待补充';
    const okText = typeof buyerUv === 'number' ? `${buyerUv.toLocaleString('zh-CN')} 人` : '待补充';
    return `购买人数巡检完成：302 仅 ${lowText}，未达 2,000 人门槛，暂不评估跨店调拨；303 已购 ${okText}，产生 ${String(suggestions)} 条跨店调拨建议。请在卡片逐条采纳或驳回，决策会实时写入台账。`;
  }
  if (scenarioId === 's6') {
    const review = results.find((entry) => entry.tool === 'ao_review_e1_and_export_proposal');
    const data = dataOf(review);
    const terms = Array.isArray(data.new_positive_terms) ? data.new_positive_terms : [];
    const top = typeof terms[0] === 'string' ? terms[0] : null;
    return top === null
      ? '口碑复盘完成，暂未达到聚类门槛，详细原因保留在轨迹中。'
      : `口碑聚类已解锁：${String(terms.length)} 个新好评词，其中「${top}」建议升级为主推卖点。请在卡片确认采纳并保留治理审批人，再导出治理提案包给人工评审。`;
  }
  return '已收到。当前提供 6 个演练入口：看客群画像、新品背书、选品拦截、波段排品、跨店调拨、口碑复盘。可点击下方入口开始。';
}