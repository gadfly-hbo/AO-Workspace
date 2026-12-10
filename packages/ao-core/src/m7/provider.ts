import { randomUUID } from 'node:crypto';
import { M7KernelError } from './errors.js';
import { M7_RULES } from './rules.js';
import type {
  M7InferencePrediction,
  M7InferenceRequest,
  M7InferenceResponse,
  M7PortraitVector,
  M7PredictDeps,
} from './types.js';
import type { ValidatedM7PredictInput } from './validation.js';
import {
  invalid,
  isPlainObject,
  normalizeNumericVector,
  requireNonBlankString,
} from './validation.js';

function responseInvalid(path: string, requirement: string): never {
  return invalid(path, requirement, 'M7_EXTERNAL_RESPONSE_INVALID');
}

export function buildInferenceRequest(
  input: ValidatedM7PredictInput,
  deps: M7PredictDeps,
): M7InferenceRequest {
  const requestId = deps.nextRequestId?.() ?? `REQ-PRED-${randomUUID()}`;
  requireNonBlankString(requestId, 'deps.nextRequestId 返回值');
  return Object.freeze({
    request_id: requestId,
    dda_snapshot_id: deps.traceability.dda_snapshot_id,
    feature_scope: M7_RULES.featureScope,
    products: Object.freeze(input.products.map((product) => Object.freeze({
      product_id: product.product_id,
      product_season: product.product_season,
      tag_price: product.tag_price,
      objective_attrs: product.objective_attrs,
      ...(product.selling_points === undefined || product.selling_points.length === 0
        ? {}
        : { selling_points: product.selling_points }),
    }))),
  });
}

function unavailable(cause: unknown): M7KernelError {
  const message = cause instanceof Error ? cause.message : String(cause);
  return new M7KernelError(
    'M7_EXTERNAL_MODEL_UNAVAILABLE',
    `外部新品预测模型不可用：${message}`,
    { cause },
  );
}

export async function callExternalModel(
  deps: M7PredictDeps,
  request: M7InferenceRequest,
  timeoutMs: number,
): Promise<unknown> {
  let pending: Promise<unknown>;
  try {
    pending = Promise.resolve(deps.externalModel.infer(request));
  } catch (error) {
    throw unavailable(error);
  }
  void pending.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`外部新品预测模型调用超过 ${timeoutMs} ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([pending, timeout]);
  } catch (error) {
    throw unavailable(error);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function normalizeTopGenes(value: unknown, path: string): readonly string[] {
  if (!Array.isArray(value) || value.length < M7_RULES.deviation.topK) {
    return responseInvalid(path, `必须是至少 ${M7_RULES.deviation.topK} 项的非空白字符串数组`);
  }
  const genes = value.map((gene, index) =>
    requireNonBlankString(gene, `${path}[${index}]`, 'M7_EXTERNAL_RESPONSE_INVALID'));
  if (new Set(genes).size !== genes.length) responseInvalid(path, '基因不得重复');
  return Object.freeze(genes);
}

function normalizePrediction(value: unknown, index: number): M7InferencePrediction {
  const path = `response.predictions[${index}]`;
  if (!isPlainObject(value)) return responseInvalid(path, '必须是普通对象');
  const productId = requireNonBlankString(
    value.product_id,
    `${path}.product_id`,
    'M7_EXTERNAL_RESPONSE_INVALID',
  );
  if (value.status !== 'ok' && value.status !== 'rejected_missing_features') {
    return responseInvalid(`${path}.status`, '必须是 ok 或 rejected_missing_features');
  }
  if (typeof value.confidence !== 'number' || !Number.isFinite(value.confidence)) {
    return responseInvalid(`${path}.confidence`, '必须是 [0, 1] 内的有限数字');
  }
  if (value.confidence < 0 || value.confidence > 1) {
    return responseInvalid(`${path}.confidence`, '必须是 [0, 1] 内的有限数字');
  }
  if (value.status === 'rejected_missing_features') {
    return Object.freeze({
      product_id: productId,
      status: value.status,
      confidence: value.confidence,
    });
  }
  const predictedPlsCode = requireNonBlankString(
    value.predicted_pls_code,
    `${path}.predicted_pls_code`,
    'M7_EXTERNAL_RESPONSE_INVALID',
  );
  const numeric = normalizeNumericVector(
    value.predicted_pls_vector,
    `${path}.predicted_pls_vector`,
    'M7_EXTERNAL_RESPONSE_INVALID',
    false,
  );
  if (Object.values(numeric).every((dimension) => dimension === 0)) {
    responseInvalid(`${path}.predicted_pls_vector`, '7 维不得全为 0');
  }
  const vectorValue = value.predicted_pls_vector as Record<string, unknown>;
  const vector: M7PortraitVector = Object.freeze({
    ...numeric,
    top_l_genes: normalizeTopGenes(vectorValue.top_l_genes, `${path}.predicted_pls_vector.top_l_genes`),
  });
  return Object.freeze({
    product_id: productId,
    status: value.status,
    predicted_pls_code: predictedPlsCode,
    predicted_pls_vector: vector,
    confidence: value.confidence,
  });
}

export function validateInferenceResponse(
  value: unknown,
  request: M7InferenceRequest,
  deps: M7PredictDeps,
): M7InferenceResponse {
  if (!isPlainObject(value)) return responseInvalid('response', '必须是普通对象');
  if (value.request_id !== request.request_id) {
    return responseInvalid('response.request_id', '必须与发出的 request_id 一致');
  }
  const externalModelVersion = requireNonBlankString(
    value.external_model_version,
    'response.external_model_version',
    'M7_EXTERNAL_RESPONSE_INVALID',
  );
  if (
    typeof value.generated_at !== 'string' ||
    value.generated_at.trim() === '' ||
    Number.isNaN(Date.parse(value.generated_at))
  ) {
    return responseInvalid('response.generated_at', '必须是 Date.parse 可解析的非空白字符串');
  }
  if (!Array.isArray(value.predictions) || value.predictions.length !== request.products.length) {
    return responseInvalid('response.predictions', '必须是与请求款数等长的数组');
  }
  const predictions = value.predictions.map(normalizePrediction);
  const requestedIds = new Set(request.products.map((product) => product.product_id));
  const responseIds = new Set(predictions.map((prediction) => prediction.product_id));
  if (
    responseIds.size !== predictions.length ||
    responseIds.size !== requestedIds.size ||
    [...requestedIds].some((productId) => !responseIds.has(productId))
  ) {
    return responseInvalid('response.predictions', 'product_id 去重后必须与请求款集合完全相等');
  }
  const providedVersion = deps.traceability.external_model_version;
  if (
    providedVersion !== undefined &&
    providedVersion !== null &&
    providedVersion !== externalModelVersion
  ) {
    return responseInvalid(
      'response.external_model_version',
      '与 deps.traceability.external_model_version 不一致',
    );
  }
  return Object.freeze({
    request_id: request.request_id,
    external_model_version: externalModelVersion,
    generated_at: value.generated_at,
    predictions: Object.freeze(predictions),
  });
}
