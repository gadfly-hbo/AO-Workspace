/**
 * `@ao/recall-decision` 公开面：独立极薄 RC 工单终审页服务与只读视图构建器。
 */
export {
  DECISION_PORT_ENV,
  DECISION_TICKET_TTL_ENV,
  DEFAULT_DECISION_HOST,
  DEFAULT_DECISION_PORT,
  DEFAULT_TICKET_TTL_SECONDS,
  DecisionServerError,
  createRecallDecisionServer,
  resolveLocalLoginAccount,
} from './server.js';
export { renderDecisionPageHtml } from './render-html.js';
export {
  assertDecisionOutputSafe,
  buildDecisionViewModel,
  redactPiiText,
} from './view-model.js';
export type {
  DecisionApiFailure,
  DecisionApiSuccess,
  DecisionBucketSlice,
  DecisionServerHandle,
  DecisionServerOptions,
  DecisionStoreOrderCard,
  DecisionTicketState,
  DecisionViewModel,
} from './types.js';
