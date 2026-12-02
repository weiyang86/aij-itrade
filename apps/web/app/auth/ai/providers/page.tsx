"use client";
import { AdminShell } from "../../../components/admin-shell";
import { AdminAiCenter } from "../../../components/admin-ai-center";
export default function Page() { return <AdminShell permission="admin.config.manage"><AdminAiCenter section="providers" /></AdminShell>; }
