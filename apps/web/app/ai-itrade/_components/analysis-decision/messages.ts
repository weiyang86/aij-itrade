import type { BusinessMessages } from "../business-locale/text";

/** Explicit interface copy only; business content and stored snapshots remain literal. */
export const messages = {
  "经营概览": ["Business overview","Ikhtisar bisnis","ภาพรวมธุรกิจ","Tổng quan kinh doanh"],
  "五个预设业务问数": ["Five preset business queries","Lima pertanyaan bisnis tetap","คำถามข้อมูลธุรกิจที่กำหนด 5 ข้อ","Năm câu hỏi nghiệp vụ có sẵn"],
  "AI 分析决策": ["AI analysis and decisions","Analisis dan keputusan AI","การวิเคราะห์และตัดสินใจ AI","Phân tích và quyết định AI"],
  "AI-iTrade · 业务记录与分析": ["AI-iTrade · Business records and analysis","AI-iTrade · Catatan dan analisis bisnis","AI-iTrade · บันทึกและวิเคราะห์ธุรกิจ","AI-iTrade · Bản ghi và phân tích nghiệp vụ"],
  "汇集营销、贸易和线索处理记录，从可核对的事实开始分析。": ["Bring marketing, trade and lead records together; analyze verifiable facts.","Gabungkan catatan pemasaran, perdagangan dan prospek; analisis fakta terverifikasi.","รวมบันทึกการตลาด การค้า และลูกค้าเป้าหมาย เริ่มวิเคราะห์จากข้อเท็จจริงที่ตรวจได้","Tập hợp bản ghi tiếp thị, thương mại và tiềm năng; bắt đầu từ dữ kiện có thể đối chiếu."],
  "概览使用原业务统计；预设问数由你选择并发起。": ["Overview uses original statistics; you choose and launch preset queries.","Ikhtisar memakai statistik asli; Anda memilih dan menjalankan pertanyaan tetap.","ภาพรวมใช้สถิติเดิม คุณเลือกและเรียกคำถามที่กำหนดเอง","Tổng quan dùng thống kê gốc; bạn chọn và khởi chạy câu hỏi có sẵn."],
  "分析功能": ["Analysis functions","Fungsi analisis","ฟังก์ชันวิเคราะห์","Chức năng phân tích"],
} as const satisfies BusinessMessages;
