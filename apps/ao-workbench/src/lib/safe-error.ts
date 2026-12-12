/** 前台可见错误统一转运营白话：不暴露内核原文、Issue 号、规格编号、错误码或网络实现细节。 */
export function safeActionError(errorCode: string | undefined, raw: string | undefined): string {
  if (errorCode === 'M7_EXTERNAL_MODEL_UNAVAILABLE') return '外部预测模型未接入，暂不能推理。';
  if (errorCode === 'E0_NOT_APPROVED') return '上市前背书未审批，暂不能签发工单。';
  if (errorCode === 'E0_FABRICATION_BLOCKED') return '草案含禁止表述，请修改后再起草。';
  if (errorCode === 'DISCOUNT_BELOW_70') return '执行折扣低于 7.0 折底价红线。';
  if (errorCode === 'Q4_INTERCEPT_REQUIRED') return '该款为不建议推商品，需填写不少于 10 字特批理由。';
  if (errorCode === 'M4_INPUT_INVALID') return '货盘参数不满足重算要求，请调整后再试。';
  if (errorCode === 'RUNTIME_INPUT_INVALID') return '操作参数不完整，请检查后重试。';
  if (errorCode === 'RUNTIME_ENTITY_NOT_FOUND') return '所选对象暂未接入系统，请更换对象。';
  const text = raw === undefined ? '' : raw.trim();
  if (text === '') return '操作未完成，请稍后重试。';
  if (/failed to fetch|networkerror|load failed/i.test(text)) return '网络连接失败，请检查本地服务后重试。';
  if (/HTTP 5\d\d/.test(text)) return '本地服务暂时不可用，请稍后重试。';
  return text
    .replace(/（[^）]*）/g, '')
    .replace(/(?:Issue|规格|错误码|内核模块|Fail-Closed)[^；。]*/g, '')
    .replace(/Host/g, '系统')
    .split(/[；。]/)[0]
    ?.trim()
    .slice(0, 80) || '操作未完成，请稍后重试。';
}
