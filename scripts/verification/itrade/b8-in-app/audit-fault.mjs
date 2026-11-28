// Root-reviewed opt-in SQL plan only. This module never executes SQL or opens a connection.
import { demand, key, uuid } from './contract.mjs';
export function auditFaultPlan({ objectName, projectId, memberId, messageId, eventId, recordId, correlationId }) {
  demand(/^b8_inapp_fault_[a-f0-9]{24}$/.test(objectName));
  demand([projectId, memberId, eventId, recordId, correlationId].every(key) && uuid(messageId));
  const literal = value => "'" + value.replaceAll("'", "''") + "'";
  const createFunction = 'CREATE FUNCTION public.' + objectName + '() RETURNS trigger LANGUAGE plpgsql AS $fault$ BEGIN '
    + "IF NEW.module='aij-notification' AND NEW.action='in_app_read' AND NEW.status='success' AND NEW.resource_type='notification_in_app_message' "
    + 'AND NEW.resource_id=' + literal(messageId) + " AND NEW.request_summary->>'projectId'=" + literal(projectId)
    + " AND NEW.request_summary->>'recipientId'=" + literal(memberId) + " AND NEW.request_summary->>'correlationId'=" + literal(correlationId)
    + ' AND EXISTS (SELECT 1 FROM public.notification_in_app_message m JOIN public.runtime_outbox e '
    + "ON m.idempotency_key='notification:'||e.id JOIN public.ai_itrade_scoped_record r ON r.id=" + literal(recordId)
    + ' WHERE m.id=' + literal(messageId) + '::uuid AND m.project_id=' + literal(projectId) + ' AND m.recipient_id=' + literal(memberId)
    + ' AND e.id=' + literal(eventId) + " AND e.payload->>'projectId'=m.project_id AND r.project_id=m.project_id AND r.synthetic=true) "
    + "THEN RAISE EXCEPTION 'synthetic B8 read audit unavailable'; END IF; RETURN NEW; END; $fault$";
  return { createFunction, createTrigger: 'CREATE TRIGGER ' + objectName + ' BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.' + objectName + '()',
    dropTrigger: 'DROP TRIGGER IF EXISTS ' + objectName + ' ON public.audit_log', dropFunction: 'DROP FUNCTION IF EXISTS public.' + objectName + '()' };
}
