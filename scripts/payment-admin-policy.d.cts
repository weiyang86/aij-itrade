export const PAYMENT_ADMIN_READ: "admin.payment.read";
export const PAYMENT_REFUND_REQUEST: "admin.payment.refund.request";
export const PAYMENT_ADMIN_DEFINITIONS: ReadonlyArray<Readonly<{
  code: "admin.payment.read" | "admin.payment.refund.request";
  name: string;
  action: "read-payment-ledger" | "request-manual-refund";
  path: string;
}>>;
