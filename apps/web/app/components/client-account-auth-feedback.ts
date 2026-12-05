export function emailRequestFeedback(response: unknown): string {
  const delivery = response && typeof response === "object" && "delivery" in response ? response.delivery : null;
  if (delivery && typeof delivery === "object" && "mode" in delivery && "recipientSupported" in delivery) {
    if (delivery.mode === "local_test") return delivery.recipientSupported
      ? "请求已受理。当前仅启用本地测试邮件，请在测试收件箱查看；这不代表公网投递。"
      : "请求已受理。当前邮件服务仅支持 example.test 测试邮箱，无法向 QQ 等公网邮箱投递。请联系管理员配置真实邮件服务后，再重新请求验证。";
    if (delivery.mode === "test") return "请求已受理。当前为测试模式，不会向真实邮箱投递。请联系管理员配置邮件服务。";
    if (delivery.mode === "unavailable" || delivery.recipientSupported !== true) return "请求已受理。当前邮件服务尚不可用，请联系管理员配置后再重新请求。";
  }
  return "请求已受理。系统只会向符合条件的账号发送邮件；受理不代表已送达。请检查收件箱和垃圾邮件，未收到时可稍后重新请求或联系管理员。";
}
