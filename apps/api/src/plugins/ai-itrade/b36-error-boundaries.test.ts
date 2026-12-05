import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { HttpException, type ArgumentsHost } from "@nestjs/common";
import { ITradeExceptionFilter } from "./ai-itrade-exception.filter";

test("recognition admission codes cross the original safe filter only with their exact statuses", async () => {
  for (const [status, code, expected] of [[503, "TRADE_RECOGNITION_CONTEXT_LIMIT", "TRADE_RECOGNITION_CONTEXT_LIMIT"],
    [503, "MARKETING_PLAN_MODEL_UNAVAILABLE", "MARKETING_PLAN_MODEL_UNAVAILABLE"],
    [429, "MARKETING_PLAN_MODEL_UNAVAILABLE", "RATE_LIMITED"],
    [429, "TRADE_RECOGNITION_LIMIT_REACHED", "TRADE_RECOGNITION_LIMIT_REACHED"],
    [429, "TRADE_RECOGNITION_REQUEST_LIMIT_REACHED", "TRADE_RECOGNITION_REQUEST_LIMIT_REACHED"],
    [429, "MODEL_REQUEST_LIMIT_REACHED", "MODEL_REQUEST_LIMIT_REACHED"],
    [503, "MODEL_REQUEST_LIMIT_REACHED", "HOST_UNAVAILABLE"],
    [503, "TRADE_RECOGNITION_LIMIT_REACHED", "HOST_UNAVAILABLE"], [429, "TRADE_RECOGNITION_CONTEXT_LIMIT", "RATE_LIMITED"],
    [503, "PRIVATE_UNKNOWN", "HOST_UNAVAILABLE"]] as const) {
    let body = "";
    const headers = new Map<string, unknown>();
    const response = { statusCode: 0, setHeader: (key: string, value: unknown) => headers.set(key, value), end: (value: string) => { body = value; } };
    const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ correlationId: "b36-safe" }) }) } as unknown as ArgumentsHost;
    await new ITradeExceptionFilter().catch(new HttpException({ code, message: "PRIVATE source", detail: "PRIVATE provider" }, status), host);
    assert.equal(response.statusCode, status);
    assert.equal(headers.get("X-AIJ-Error-Code"), expected);
    assert.equal(JSON.parse(body).error.code, expected);
    assert.equal(body.includes("PRIVATE"), false);
  }
});
