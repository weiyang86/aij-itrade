"use client";
import type { ComponentProps } from "react";
import { KnowledgeCitationDetails as OriginalDetails } from "../../../components/client-knowledge-citation";
import { useBusinessText } from "./context";
import type { BusinessMessages } from "./text";

const messages: BusinessMessages = {
  "当前可用来源，不是历史原文快照": ["Currently available source, not a historical snapshot", "Sumber yang tersedia saat ini, bukan cuplikan historis", "แหล่งข้อมูลปัจจุบัน ไม่ใช่สำเนาต้นฉบับในอดีต", "Nguồn hiện có, không phải bản chụp nội dung lịch sử"],
  "以下是当前重新核验的保存文本。资料原文的不可变版本可在资料管理中查看；来源变更后旧回答将拒绝读取。": ["This saved text has just been rechecked. Immutable source versions are available in material management. Old answers become unavailable if their source changes.", "Teks tersimpan ini telah diperiksa kembali. Versi sumber tetap tersedia di pengelolaan materi. Jawaban lama tidak dapat dibaca jika sumbernya berubah.", "ข้อความที่บันทึกนี้ผ่านการตรวจสอบใหม่แล้ว ดูฉบับต้นฉบับที่แก้ไขไม่ได้ในการจัดการข้อมูล หากแหล่งข้อมูลเปลี่ยน คำตอบเดิมจะไม่สามารถอ่านได้", "Văn bản đã lưu này vừa được kiểm tra lại. Có thể xem phiên bản gốc bất biến trong quản lý tài liệu. Khi nguồn thay đổi, câu trả lời cũ sẽ không còn được đọc."],
  "以下是知识库当前保存的提取文本；知识库尚无不可变版本，不代表回答生成时的历史原文，也不会重新访问外部网页。": ["This is the extracted text currently saved in the knowledge base. It has no immutable version and does not represent the source at answer time. External pages are not fetched again.", "Ini adalah teks hasil ekstraksi yang kini tersimpan di basis pengetahuan. Belum ada versi tetap dan teks ini tidak mewakili sumber saat jawaban dibuat. Halaman eksternal tidak diakses kembali.", "นี่คือข้อความที่สกัดและบันทึกอยู่ในฐานความรู้ปัจจุบัน ยังไม่มีฉบับที่แก้ไขไม่ได้ จึงไม่ใช่ต้นฉบับขณะสร้างคำตอบ และจะไม่เปิดเว็บภายนอกซ้ำ", "Đây là văn bản trích xuất hiện được lưu trong kho tri thức. Chưa có phiên bản bất biến nên không đại diện cho nguồn lúc tạo câu trả lời. Hệ thống không tải lại trang bên ngoài."],
  "标题": ["Title", "Judul", "ชื่อเรื่อง", "Tiêu đề"],
  "文档编号": ["Document code", "Kode dokumen", "รหัสเอกสาร", "Mã tài liệu"],
  "当前文本更新时间": ["Current text updated", "Pembaruan teks saat ini", "เวลาอัปเดตข้อความปัจจุบัน", "Thời gian cập nhật văn bản hiện tại"],
  "当前文本 SHA-256": ["Current text SHA-256", "SHA-256 teks saat ini", "SHA-256 ของข้อความปัจจุบัน", "SHA-256 của văn bản hiện tại"],
  "回答中的引用摘录": ["Excerpt cited in the answer", "Kutipan dalam jawaban", "ข้อความที่อ้างอิงในคำตอบ", "Trích đoạn được dẫn trong câu trả lời"],
  "当前保存文本": ["Currently saved text", "Teks yang tersimpan saat ini", "ข้อความที่บันทึกอยู่ปัจจุบัน", "Văn bản hiện đã lưu"],
};

/** Presentation-only adapter; original citation, permission and source owners remain unchanged. */
export function KnowledgeCitationDetails(props: Omit<ComponentProps<typeof OriginalDetails>, "interfaceText">) {
  const t = useBusinessText(messages);
  return <OriginalDetails {...props} interfaceText={t} />;
}
