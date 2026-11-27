// Synthetic component fixture only; never imported by an application route.
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { RouterContext } from "next/dist/shared/lib/router-context.shared-runtime";
import { ITradeAdminFrame } from "./ITradeAdminFrame";

const leaf = (id, title, path) => ({ id, title, path, children: [] });
const syntheticMenus = [{ id: "synthetic-system", title: "合成系统管理", path: null, children: [
  leaf("synthetic-users", "合成管理员", "/synthetic/users"),
  { id: "synthetic-access", title: "合成权限分组", path: null, children: [leaf("synthetic-roles", "合成角色", "/synthetic/roles")] },
] }, { id: "synthetic-business", title: "合成业务分组", path: null, children: [leaf("synthetic-client", "合成客户", "/synthetic/clients")] }];
let logoutCalls = 0;
function Fixture() {
  const [props, setProps] = useState({ menus: syntheticMenus, pathname: "/synthetic/roles", identityLabel: "合成测试管理员", footerNote: "组件测试 · 非真实业务数据" });
  useEffect(() => {
    window.itradeShellTest = { update: changes => setProps(previous => ({ ...previous, ...changes })), logoutCalls: () => logoutCalls };
    return () => { delete window.itradeShellTest; };
  }, []);
  const router = { pathname: props.pathname, asPath: props.pathname, isReady: true, locale: undefined,
    beforePopState() {}, prefetch: async () => {}, push: async path => { setProps(previous => ({ ...previous, pathname: path })); return true; } };
  return <RouterContext.Provider value={router}>
    <ITradeAdminFrame {...props} onLogout={() => { logoutCalls++; }}>
      <h1>组件测试（合成）</h1><p>仅验证外壳布局与交互，不连接账号、权限、API 或数据库。</p>
      <button type="button">宿主操作按钮</button>
    </ITradeAdminFrame>
  </RouterContext.Provider>;
}
createRoot(document.getElementById("root")).render(<Fixture />);
