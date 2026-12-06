import type { MessageValues } from "../business-locale/text";

export type InterfaceText = (source: string, values?: MessageValues) => string;

/** Explicit owner notices only; unknown message bodies stay literal. Codes and CIDs never change. */
export function localizeMessage<T extends string | null | undefined>(t: InterfaceText, message: T): T {
  if (message == null) return message;
  const match = /^(.*?)( 代码：([A-Z][A-Z0-9_]{0,127}))?( · CID[： ]([A-Za-z0-9._:-]{1,128}))?( 关联编号：([A-Za-z0-9_-]{1,128}))?$/.exec(message);
  if (!match) return message;
  let base = match[1];
  const retained = " 保留上次已载入数据与已打开资料中的输入。";
  const tail = base.endsWith(retained) ? retained : "";
  if (tail) base = base.slice(0, -tail.length);
  let content = t(base);
  const index = /^索引版本 (\d+) 已就绪，共 (\d+) 个实际分块。$/.exec(base);
  const build = /^构建失败：([A-Z][A-Z0-9_]{0,127})。可核对后发起新请求。$/.exec(base);
  const revision = /^已读取版本 (\d+)，输入已保留；请核对后保存。$/.exec(base);
  if (index) content = t("索引版本 {version} 已就绪，共 {count} 个实际分块。", { version: index[1], count: index[2] });
  if (build) content = t("构建失败：{code}。可核对后发起新请求。", { code: build[1] });
  if (revision) content = t("已读取版本 {version}，输入已保留；请核对后保存。", { version: revision[1] });
  return (content + (tail ? t(tail) : "") + (match[2] ? t(" 代码：{code}", { code: match[3] }) : "") + (match[4] ?? "") + (match[6] ? t(" 关联编号：{id}", { id: match[7] }) : "")) as T;
}
