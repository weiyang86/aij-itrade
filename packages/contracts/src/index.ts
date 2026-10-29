export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  message: string;
}

export function createSuccessEnvelope<T>(data: T, message = "ok"): SuccessEnvelope<T> {
  return { success: true, data, message };
}

export function isSuccessEnvelope(value: unknown): value is SuccessEnvelope<unknown> {
  return value !== null && typeof value === "object" &&
    "success" in value && value.success === true &&
    "data" in value && "message" in value && typeof value.message === "string";
}
