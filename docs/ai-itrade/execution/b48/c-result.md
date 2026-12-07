# IT-070-C 合同与加密校验

精确标题：IT-B48 业务迁移包合同与加密校验。原dev唯一Writer，基线ffc97a75；状态CODE_VERIFIED / OWNER_CHECK_PENDING，候选导出/导入尚未接入，不代表完整业务迁移已运行。

新增纯Node业务包格式与AES-256-GCM/gzip封装，绑定来源范围、五类内容、归档、文件字节/类型/名称/校验和、准确计数及稳定包指纹。拒绝身份密钥字段、原型键、混合来源、缺附件、超限和被篡改密文；只读合同验证没有数据库/HTTP/模型调用。

`node --test scripts/ai-itrade/migration/format.test.mjs` 7项通过，无失败/跳过；目标ESLint及diff检查通过。正式`pnpm verify:task -- IT-070-C` PASS，报告`.artifacts/verification/IT-070-C/run-i8aitA/report.json`。首次lint发现控制字符正则，改为逐字符检查；首次注册缺少必需prerequisites被原runner拒绝，补原pinned-environment前置后通过，失败记录run-rQbLHj保留。

无应用API、权限、schema、配置、运行环境或原业务记录变化。下游A/B以本卡已验证提交为明确基线；原dev共享CLI、真实受保护测试、工具交付及最终推送由root M执行。合同见同目录contract.md。
