# IT-B32-B 贸易文档连续处理引导

Task task_661c76f92ba7，root唯一Writer，从80193899a39d78fa80feff9cd85a61ec4ec7b9c5接续；无新Dispatch/worktree。原工作台、FileAsset、PDF提取和贸易写入owner均复用。

顶部和底部明确“保存并进入AI识别/下一步”；仅原保存成功后继续，409保留草稿。上传PDF没有原文时，通过“提取PDF文字并继续”复用同一FileAsset，核对原页码和文字后保存准确新贸易源版本，再进入第2步。识别面板优先显示，不自动发起模型或把文件上传当识别成功。输入限制改为原文件owner实际5MB及支持格式；Office明确需转换，不保留虚假的20MB承诺。

历史文件名只作可逆显示兼容；已丢字节时提示重新确认，不更改旧资料/报告/审计。原身份切换fence、上传取消、迟到进度、当前记录归属、FileAsset独立下载资格和CAS保持。

正式IT-054-B/run-b7whew PASS：原文档/workbench/PDF合同、实际View保存成功继续、409保留输入、相同PDF不重复上传及历史名称。完整API/Web类型及定向lint通过，实际生产联编B32-build.json PASS。真实接口及原生上传→提取→保存→识别就绪见B32-http.json/B32-native.json；本卡没有新识别模型调用，原B17/B31识别历史兼容证据复用。最终截图/READY/cleanHEAD以B32-final.json PASS为准。

无DDL、权限提升或新模型链。STOP，原范围由总控接收；OWNER_CHECK_PENDING，父卡和B31负责人状态保持。
