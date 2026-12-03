# IT-B32-A 中文文件名与上传进度

Task task_8cb77b0d9988，root唯一Writer，dev基线80193899a39d78fa80feff9cd85a61ec4ec7b9c5。Orca256终端满，无新Dispatch/worktree，不回收未知资源。

原FileAsset owner在清除控制字符之前严格还原multipart Latin1承载的UTF-8文件名，保留原Unicode、路径叶名/NFC/长度限制；不改字节、checksum、存储或访问资格。SDK仅对显式要求上传进度的FormData使用原Cookie/header合同下的XHR，进度来自浏览器实际发送字节；100%只表示传输完成，保存确认仍等待原响应。取消/网络失败沿原拒绝和身份隔离。

正式IT-054-A/run-LqpEk8 PASS：原命名规范化、实际字节进度、100%不提前成功、原SDK Cookie/header/error/abort合同。原目标测试失败ERR_REQUIRE_ESM已修正为Node24原生TS导入，未改依赖或断言标准。真实中文合成PDF上传、列表、UTF-8下载名、原字节一致、外用户404及匿名401见忽略B32-http.json。原生0/100字节进度见B32-native-intent.json；仅上传一次。

本卡是原owner修复候选，贸易组件接线由B/M完成；最终cleanHEAD/READY/同SHA两宽图仅以B32-final.json PASS为准。无迁移、授权扩张或本卡模型调用。原不可变历史不改写；已经丢失编码字节的旧文件名不能猜补。STOP，本卡范围交总控串行集成；OWNER_CHECK_PENDING不等于负责人接收。
