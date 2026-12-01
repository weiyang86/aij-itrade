import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { HttpException, type ArgumentsHost } from "@nestjs/common";
import { ITradeExceptionFilter } from "./ai-itrade-exception.filter";

for (const [status, code] of [
  [409, "PDF_EVIDENCE_UNSUPPORTED_REPORT"], [409, "PDF_EVIDENCE_BINDING_INVALID"],
  [422, "PDF_EVIDENCE_UNSUPPORTED_SOURCE"], [503, "PDF_EVIDENCE_OWNER_UNAVAILABLE"],
] as const) {
  test(`PDF evidence preserves safe ${status}/${code} without exposing original exception fields`, async () => {
    const headers = new Map<string, unknown>(); let body = "";
    const response = { statusCode: 0, setHeader: (key: string, value: unknown) => headers.set(key, value), end: (value: string) => { body = value; } };
    const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ correlationId: "b18-safe-cid" }) }) } as unknown as ArgumentsHost;
    await new ITradeExceptionFilter().catch(new HttpException({ code, message: "PRIVATE body", before: "PRIVATE source", stack: "PRIVATE stack" }, status), host);
    assert.equal(response.statusCode, status); assert.equal(headers.get("X-AIJ-Error-Code"), code);
    assert.equal(headers.has("Content-Disposition"), false); assert.equal(body.includes("PRIVATE"), false);
    assert.deepEqual(JSON.parse(body), { success: false, data: null, message: code,
      error: { code, message: code, correlationId: "b18-safe-cid" } });
  });
}

test("unknown 422 and wrong-status evidence codes use safe generic errors", async () => {
  for (const [status, input, expected] of [[422, "PRIVATE_UNKNOWN", "UNSUPPORTED_SOURCE"], [400, "PDF_EVIDENCE_BINDING_INVALID", "SCOPE_REQUIRED"],
    [409, "PDF_EVIDENCE_OWNER_UNAVAILABLE", "VERSION_CONFLICT"]] as const) {
    let body = "";
    const response = { statusCode: 0, setHeader: () => {}, end: (value: string) => { body = value; } };
    const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({}) }) } as unknown as ArgumentsHost;
    await new ITradeExceptionFilter().catch(new HttpException({ code: input, message: "PRIVATE" }, status), host);
    assert.equal(response.statusCode, status); assert.equal(JSON.parse(body).error.code, expected);
    assert.equal(body.includes("PRIVATE"), false);
  }
});
