import type { BusinessMessages } from "../_components/business-locale/text";

/** Static interface copy only. Interpolated business values are preserved verbatim. */
export const messages = {
  "请切换到该任务所在企业后重试。": ["Switch to this task’s enterprise and retry.","Beralih ke perusahaan tugas ini lalu coba lagi.","สลับไปบริษัทของงานนี้แล้วลองใหม่","Chuyển sang doanh nghiệp của tác vụ rồi thử lại."],
  "活动内容已另行编辑，请核对活动当前页面后发布。": ["Campaign was edited separately. Check its current page before publishing.","Kampanye diedit terpisah. Periksa halaman kini sebelum terbit.","กิจกรรมถูกแก้แยกแล้ว ตรวจหน้าปัจจุบันก่อนเผยแพร่","Chiến dịch đã được sửa riêng. Kiểm tra trang hiện tại trước đăng."],
  "此活动版本已撤回，请在活动中保存新版本后发布。": ["This campaign version was withdrawn. Save a new version in campaigns before publishing.","Versi kampanye ditarik. Simpan versi baru sebelum terbit.","กิจกรรมรุ่นนี้ถอนแล้ว บันทึกรุ่นใหม่ในกิจกรรมก่อนเผยแพร่","Bản chiến dịch đã thu hồi. Lưu bản mới trong chiến dịch trước đăng."],
  "任务或活动版本已变化，请读取最新内容后再发布。": ["Task or campaign changed. Read latest content before publishing.","Tugas/kampanye berubah. Baca isi terbaru sebelum terbit.","รุ่นงานหรือกิจกรรมเปลี่ยน อ่านเนื้อหาล่าสุดก่อนเผยแพร่","Tác vụ/chiến dịch đã đổi. Đọc nội dung mới nhất trước đăng."],
  "当前活动或公开页面不可用，请到活动与线索中核对。": ["Campaign or public page unavailable. Check Campaigns and leads.","Kampanye/halaman publik tidak tersedia. Periksa Kampanye dan prospek.","กิจกรรมหรือหน้าสาธารณะใช้ไม่ได้ ตรวจในกิจกรรมและลูกค้าเป้าหมาย","Chiến dịch/trang công khai không khả dụng. Kiểm tra ở Chiến dịch và khách tiềm năng."],
  "发布尚未确认完成，请使用同一操作重试；系统会复用原请求。": ["Publication unconfirmed. Retry the same action; the original request is reused.","Publikasi belum pasti. Ulangi tindakan sama; permintaan asli dipakai kembali.","ยังไม่ยืนยันเผยแพร่ ลองการทำงานเดิม ระบบใช้คำขอเดิม","Chưa xác nhận đăng. Thử cùng thao tác; hệ thống dùng lại yêu cầu gốc."],
} satisfies BusinessMessages;
