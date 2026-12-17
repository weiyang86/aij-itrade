"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Empty, Modal } from "antd";
import { PageHeading } from "@aij/ui";
import { useBusinessText } from "../business-locale/context";
import type { BusinessMessages } from "../business-locale/text";
import base from "../business-overview/business-overview.module.css";
import { KnowledgeSharingPanel, type KnowledgeSharingProps, type SharingPublishedItem } from "../knowledge-sharing";
import { SharedKnowledgeQuestionsPanel, type SharedKnowledgeQuestionsProps } from "../shared-knowledge-questions";
import { RetainedTabs, type PortalTab } from "./retained-tabs";
import styles from "./styles.module.css";

const messages: BusinessMessages = {
  "知识资料": ["Knowledge library", "Pustaka pengetahuan", "คลังความรู้", "Thư viện tri thức"],
  "我的资料": ["My materials", "Materi saya", "เอกสารของฉัน", "Tài liệu của tôi"],
  "已发布共享": ["Published materials", "Materi terbit", "เอกสารที่เผยแพร่", "Tài liệu đã xuất bản"],
  "共享审核": ["Sharing review", "Peninjauan berbagi", "ตรวจสอบการแชร์", "Duyệt chia sẻ"],
  "共享申请": ["Sharing requests", "Permintaan berbagi", "คำขอแชร์", "Yêu cầu chia sẻ"],
  "共享问答历史": ["Shared Q&A history", "Riwayat tanya jawab bersama", "ประวัติถามตอบจากเอกสารที่แชร์", "Lịch sử hỏi đáp tài liệu chia sẻ"],
  "就此资料提问": ["Ask about this document", "Tanya tentang dokumen ini", "ถามเกี่ยวกับเอกสารนี้", "Hỏi về tài liệu này"],
  "索引工具": ["Index tools", "Alat indeks", "เครื่องมือดัชนี", "Công cụ chỉ mục"],
  "分块索引": ["Chunk indexes", "Indeks potongan", "ดัชนีส่วนเอกสาร", "Chỉ mục đoạn"],
  "分块问答": ["Indexed Q&A", "Tanya jawab terindeks", "ถามตอบจากดัชนี", "Hỏi đáp theo chỉ mục"],
  "文字 PDF 资料": ["Text PDF materials", "Materi PDF teks", "เอกสาร PDF แบบข้อความ", "Tài liệu PDF văn bản"],
  "当前没有可访问的资料视图": ["No available library views", "Tidak ada tampilan pustaka", "ไม่มีมุมมองคลังที่เข้าถึงได้", "Không có mục thư viện khả dụng"],
};
const hashes = {
  library: "#knowledge-library", published: "#knowledge-shared", review: "#knowledge-review",
  index: "#knowledge-index", questions: "#indexed-knowledge-questions",
} as const;

export function KnowledgeLibrary({ enterpriseName, materials, index, indexedQuestions, pdfHref, sharing, sharedQuestions, historyHref }: {
  enterpriseName: string;
  materials?: ReactNode;
  index?: ReactNode;
  indexedQuestions?: ReactNode;
  pdfHref?: string;
  sharing?: KnowledgeSharingProps;
  sharedQuestions?: SharedKnowledgeQuestionsProps;
  historyHref?: string;
}) {
  const t = useBusinessText(messages);
  const [active, setActive] = useState("library");
  const [indexTab, setIndexTab] = useState("index");
  const [showIndex, setShowIndex] = useState(false);
  const [indexVisited, setIndexVisited] = useState(false);
  const [publication, setPublication] = useState<SharingPublishedItem>();

  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash;
      setActive(hash === hashes.published ? "published" : hash === hashes.review ? "review" : "library");
      if (hash === hashes.index || hash === hashes.questions) {
        setIndexTab(hash === hashes.index ? "index" : "questions");
        setShowIndex(true);
        setIndexVisited(true);
      }
    };
    const clear = () => setPublication(undefined);
    const visibility = () => { if (document.hidden) clear(); };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("pagehide", clear);
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  const select = (id: string) => {
    setActive(id);
    window.history.replaceState(null, "", id === "published" ? hashes.published : id === "review" ? hashes.review : hashes.library);
  };
  const renderSections = ({ published, review }: { published?: ReactNode; review: ReactNode }) => {
    const tabs: PortalTab[] = [];
    if (materials || pdfHref) tabs.push({ id: "library", label: t("我的资料"), view: <>
      {materials}
      {pdfHref && <p><Link href={pdfHref}>{t("文字 PDF 资料")} ↗</Link></p>}
      {index && <details className={`${base.panel} ${styles.libraryTools}`} open={showIndex} onToggle={event => {
        setShowIndex(event.currentTarget.open);
        if (event.currentTarget.open) setIndexVisited(true);
      }}>
        <summary>{t("索引工具")}</summary>
        {indexVisited && <RetainedTabs label={t("索引工具")} active={indexTab} onChange={id => {
          setIndexTab(id);
          window.history.replaceState(null, "", id === "questions" ? hashes.questions : hashes.index);
        }} tabs={[
          { id: "index", label: t("分块索引"), view: <section id="knowledge-index">{index}</section> },
          ...(indexedQuestions ? [{ id: "questions", label: t("分块问答"), view: <section id="indexed-knowledge-questions">{indexedQuestions}</section> }] : []),
        ]} />}
      </details>}
    </> });
    if (sharing?.permissions.query || sharedQuestions) tabs.push({ id: "published", label: t("已发布共享"), view: <>
      {historyHref && <p><Link href={historyHref}>{t("共享问答历史")} ↗</Link></p>}
      {published ?? (!sharing && sharedQuestions && <SharedKnowledgeQuestionsPanel {...sharedQuestions} />)}
    </> });
    const canReview = sharing?.permissions.review && sharing.permissions.operate;
    if (sharing?.permissions.manage || canReview) {
      tabs.push({ id: "review", label: t(canReview ? "共享审核" : "共享申请"), view: review });
    }
    return tabs.length ? <RetainedTabs label={t("知识资料")} active={active} onChange={select} tabs={tabs} />
      : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("当前没有可访问的资料视图")} />;
  };

  return <section className={`${base.workbench} ${styles.library}`}>
    <PageHeading className={base.heading} eyebrow="AI-iTrade" title={t("知识资料")} description={enterpriseName} />
    {sharing ? <KnowledgeSharingPanel {...sharing} renderSections={renderSections}
      onAskPublication={sharedQuestions?.permissions.operate ? setPublication : undefined} /> : renderSections({ published: null, review: null })}
    {publication && sharedQuestions?.permissions.operate && <Modal title={t("就此资料提问")} open width={880}
      onCancel={() => setPublication(undefined)} footer={null}>
      <SharedKnowledgeQuestionsPanel {...sharedQuestions} fixedSource={publication} />
    </Modal>}
  </section>;
}
