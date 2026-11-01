"use strict";

const PAYMENT_ADMIN_READ = "admin.payment.read";
const PAYMENT_REFUND_REQUEST = "admin.payment.refund.request";
const PAYMENT_ADMIN_DEFINITIONS = Object.freeze([
  Object.freeze({ code: PAYMENT_ADMIN_READ, name: "AIJ 支付查询", action: "read-payment-ledger", path: "/api/admin/payments/orders" }),
  Object.freeze({ code: PAYMENT_REFUND_REQUEST, name: "AIJ 人工退款申请", action: "request-manual-refund", path: "/api/admin/payments/orders/:id/refund-requests" })
]);

module.exports = { PAYMENT_ADMIN_READ, PAYMENT_REFUND_REQUEST, PAYMENT_ADMIN_DEFINITIONS };
