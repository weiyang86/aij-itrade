/** Prototype logical catalog; source and license notes in HANDOFF.md. */
export default {
  "layers": [
    {
      "code": "ODS",
      "name": "业务源表",
      "color": "cyan"
    },
    {
      "code": "DWD",
      "name": "治理明细",
      "color": "blue"
    },
    {
      "code": "DWS",
      "name": "业务主题库",
      "color": "violet"
    },
    {
      "code": "ADS",
      "name": "应用服务",
      "color": "mint"
    }
  ],
  "tables": [
    {
      "id": "ods_trade_document",
      "name": "贸易文档",
      "glyph": "file",
      "fields": [
        [
          "doc_id",
          "STRING",
          "主键"
        ],
        [
          "destination",
          "STRING",
          "原始目的地"
        ],
        [
          "received_at",
          "TIMESTAMP",
          "接收时间"
        ]
      ],
      "route": "trade",
      "code": "ODS",
      "layer": "业务源表",
      "color": "cyan",
      "level": 0
    },
    {
      "id": "ods_marketing_lead",
      "name": "活动线索",
      "glyph": "leads",
      "fields": [
        [
          "lead_id",
          "STRING",
          "主键"
        ],
        [
          "country",
          "STRING",
          "原始国家"
        ],
        [
          "email",
          "STRING",
          "去重输入"
        ]
      ],
      "route": "marketing",
      "code": "ODS",
      "layer": "业务源表",
      "color": "cyan",
      "level": 0
    },
    {
      "id": "ods_channel_event",
      "name": "沟通事件",
      "glyph": "chat",
      "fields": [
        [
          "event_id",
          "STRING",
          "主键"
        ],
        [
          "contact_id",
          "STRING",
          "联系标识"
        ],
        [
          "platform",
          "STRING",
          "消息渠道"
        ]
      ],
      "route": "communication",
      "code": "ODS",
      "layer": "业务源表",
      "color": "cyan",
      "level": 0
    },
    {
      "id": "ods_industry_document",
      "name": "行业资料",
      "glyph": "knowledge",
      "fields": [
        [
          "source_id",
          "STRING",
          "主键"
        ],
        [
          "source_ref",
          "STRING",
          "来源编号与版本"
        ],
        [
          "topic_code",
          "STRING",
          "主题代码"
        ],
        [
          "version",
          "INTEGER",
          "源文档版本"
        ],
        [
          "batch_id",
          "STRING",
          "导入批次"
        ]
      ],
      "route": "rag",
      "code": "ODS",
      "layer": "业务源表",
      "color": "cyan",
      "level": 0
    },
    {
      "id": "dwd_trade_fact",
      "name": "贸易结构化",
      "glyph": "trade",
      "fields": [
        [
          "doc_id",
          "STRING",
          "源文档键"
        ],
        [
          "country_code",
          "STRING",
          "标准化国家"
        ],
        [
          "risk_flag",
          "BOOLEAN",
          "规则命中"
        ]
      ],
      "route": "trade",
      "code": "DWD",
      "layer": "治理明细",
      "color": "blue",
      "level": 1
    },
    {
      "id": "dwd_lead_profile",
      "name": "线索标准化",
      "glyph": "leads",
      "fields": [
        [
          "lead_id",
          "STRING",
          "来源线索键"
        ],
        [
          "country_code",
          "STRING",
          "标准化国家"
        ],
        [
          "customer_key",
          "STRING",
          "去重客户键"
        ]
      ],
      "route": "",
      "code": "DWD",
      "layer": "治理明细",
      "color": "blue",
      "level": 1
    },
    {
      "id": "dwd_session_event",
      "name": "会话事件清洗",
      "glyph": "chat",
      "fields": [
        [
          "event_id",
          "STRING",
          "来源事件键"
        ],
        [
          "customer_key",
          "STRING",
          "去重客户键"
        ],
        [
          "synced_at",
          "TIMESTAMP",
          "标准事件时间"
        ]
      ],
      "route": "",
      "code": "DWD",
      "layer": "治理明细",
      "color": "blue",
      "level": 1
    },
    {
      "id": "dwd_knowledge_chunk",
      "name": "知识分块与索引",
      "glyph": "knowledge",
      "fields": [
        [
          "chunk_id",
          "STRING",
          "主键"
        ],
        [
          "source_id",
          "STRING",
          "来源资料键"
        ],
        [
          "source_ref",
          "STRING",
          "来源编号与版本"
        ],
        [
          "topic_code",
          "STRING",
          "主题代码"
        ],
        [
          "source_version",
          "INTEGER",
          "源文档版本"
        ],
        [
          "batch_id",
          "STRING",
          "导入批次"
        ]
      ],
      "route": "rag",
      "code": "DWD",
      "layer": "治理明细",
      "color": "blue",
      "level": 1
    },
    {
      "id": "dws_trade_compliance",
      "name": "贸易合规",
      "glyph": "shield",
      "fields": [
        [
          "doc_id",
          "STRING",
          "源文档键"
        ],
        [
          "chunk_id",
          "STRING",
          "证据片段键"
        ],
        [
          "source_ref",
          "STRING",
          "合规证据出处"
        ],
        [
          "risk_level",
          "STRING",
          "风险分级"
        ],
        [
          "topic_code",
          "STRING",
          "主题代码"
        ]
      ],
      "route": "rag/compliance",
      "code": "DWS",
      "layer": "业务主题库",
      "color": "violet",
      "level": 2
    },
    {
      "id": "dws_market_signals",
      "name": "海外市场",
      "glyph": "globe",
      "fields": [
        [
          "lead_id",
          "STRING",
          "来源线索键"
        ],
        [
          "chunk_id",
          "STRING",
          "证据片段键"
        ],
        [
          "country_code",
          "STRING",
          "标准化国家"
        ],
        [
          "topic_code",
          "STRING",
          "主题代码"
        ]
      ],
      "route": "rag/market",
      "code": "DWS",
      "layer": "业务主题库",
      "color": "violet",
      "level": 2
    },
    {
      "id": "dws_trade_operations",
      "name": "贸易经营",
      "glyph": "analysis",
      "fields": [
        [
          "doc_id",
          "STRING",
          "源文档键"
        ],
        [
          "customer_key",
          "STRING",
          "去重客户键"
        ],
        [
          "event_id",
          "STRING",
          "来源事件键"
        ],
        [
          "chunk_id",
          "STRING",
          "证据片段键"
        ],
        [
          "topic_code",
          "STRING",
          "主题代码"
        ]
      ],
      "route": "rag/operations",
      "code": "DWS",
      "layer": "业务主题库",
      "color": "violet",
      "level": 2
    },
    {
      "id": "ads_trade_review",
      "name": "合规审阅",
      "glyph": "shield",
      "fields": [
        [
          "doc_id",
          "STRING",
          "源文档键"
        ],
        [
          "risk_level",
          "STRING",
          "风险分级"
        ]
      ],
      "route": "trade",
      "code": "ADS",
      "layer": "应用服务",
      "color": "mint",
      "level": 3
    },
    {
      "id": "ads_campaign_insight",
      "name": "营销洞察",
      "glyph": "marketing",
      "fields": [
        [
          "lead_id",
          "STRING",
          "来源线索键"
        ],
        [
          "country_code",
          "STRING",
          "标准化国家"
        ]
      ],
      "route": "marketing",
      "code": "ADS",
      "layer": "应用服务",
      "color": "mint",
      "level": 3
    },
    {
      "id": "ads_operating_metrics",
      "name": "经营决策",
      "glyph": "analysis",
      "fields": [
        [
          "customer_key",
          "STRING",
          "去重客户键"
        ],
        [
          "event_id",
          "STRING",
          "来源事件键"
        ]
      ],
      "route": "analysis",
      "code": "ADS",
      "layer": "应用服务",
      "color": "mint",
      "level": 3
    },
    {
      "id": "ads_rag_citations",
      "name": "RAG 知识检索",
      "glyph": "search",
      "fields": [
        [
          "chunk_id",
          "STRING",
          "证据片段键"
        ],
        [
          "source_ref",
          "STRING",
          "用户可见引用"
        ],
        [
          "topic_code",
          "STRING",
          "主题代码"
        ]
      ],
      "route": "rag",
      "code": "ADS",
      "layer": "应用服务",
      "color": "mint",
      "level": 3
    }
  ],
  "relations": [
    {
      "id": 0,
      "from": "ods_trade_document",
      "to": "dwd_trade_fact",
      "fromKey": "doc_id",
      "toKey": "doc_id",
      "transform": "字段提取"
    },
    {
      "id": 1,
      "from": "ods_marketing_lead",
      "to": "dwd_lead_profile",
      "fromKey": "lead_id",
      "toKey": "lead_id",
      "transform": "线索去重",
      "mappedKeys": [
        "country",
        "country_code"
      ]
    },
    {
      "id": 2,
      "from": "ods_channel_event",
      "to": "dwd_session_event",
      "fromKey": "event_id",
      "toKey": "event_id",
      "transform": "事件清洗"
    },
    {
      "id": 3,
      "from": "ods_industry_document",
      "to": "dwd_knowledge_chunk",
      "fromKey": "source_id",
      "toKey": "source_id",
      "transform": "分块并保留版本",
      "mappedKeys": [
        "source_ref",
        "source_ref"
      ]
    },
    {
      "id": 4,
      "from": "dwd_trade_fact",
      "to": "dws_trade_compliance",
      "fromKey": "doc_id",
      "toKey": "doc_id",
      "transform": "风险归类"
    },
    {
      "id": 5,
      "from": "dwd_trade_fact",
      "to": "dws_trade_operations",
      "fromKey": "doc_id",
      "toKey": "doc_id",
      "transform": "单据归集"
    },
    {
      "id": 6,
      "from": "dwd_lead_profile",
      "to": "dws_market_signals",
      "fromKey": "lead_id",
      "toKey": "lead_id",
      "transform": "市场归集",
      "mappedKeys": [
        "country_code",
        "country_code"
      ]
    },
    {
      "id": 7,
      "from": "dwd_lead_profile",
      "to": "dws_trade_operations",
      "fromKey": "customer_key",
      "toKey": "customer_key",
      "transform": "客户归并"
    },
    {
      "id": 8,
      "from": "dwd_session_event",
      "to": "dws_trade_operations",
      "fromKey": "event_id",
      "toKey": "event_id",
      "transform": "事件归集"
    },
    {
      "id": 9,
      "from": "dwd_knowledge_chunk",
      "to": "dws_trade_compliance",
      "fromKey": "chunk_id",
      "toKey": "chunk_id",
      "transform": "合规主题索引",
      "mappedKeys": [
        "source_ref",
        "source_ref"
      ]
    },
    {
      "id": 10,
      "from": "dwd_knowledge_chunk",
      "to": "dws_market_signals",
      "fromKey": "chunk_id",
      "toKey": "chunk_id",
      "transform": "市场主题索引"
    },
    {
      "id": 11,
      "from": "dwd_knowledge_chunk",
      "to": "dws_trade_operations",
      "fromKey": "chunk_id",
      "toKey": "chunk_id",
      "transform": "经营主题索引"
    },
    {
      "id": 12,
      "from": "dws_trade_compliance",
      "to": "ads_trade_review",
      "fromKey": "doc_id",
      "toKey": "doc_id",
      "transform": "审阅用数"
    },
    {
      "id": 13,
      "from": "dws_market_signals",
      "to": "ads_campaign_insight",
      "fromKey": "lead_id",
      "toKey": "lead_id",
      "transform": "洞察用数",
      "mappedKeys": [
        "country_code",
        "country_code"
      ]
    },
    {
      "id": 14,
      "from": "dws_trade_operations",
      "to": "ads_operating_metrics",
      "fromKey": "event_id",
      "toKey": "event_id",
      "transform": "指标用数"
    },
    {
      "id": 15,
      "from": "dws_trade_compliance",
      "to": "ads_rag_citations",
      "fromKey": "chunk_id",
      "toKey": "chunk_id",
      "transform": "合规引用",
      "mappedKeys": [
        "source_ref",
        "source_ref"
      ]
    },
    {
      "id": 16,
      "from": "dws_market_signals",
      "to": "ads_rag_citations",
      "fromKey": "chunk_id",
      "toKey": "chunk_id",
      "transform": "市场引用"
    },
    {
      "id": 17,
      "from": "dws_trade_operations",
      "to": "ads_rag_citations",
      "fromKey": "chunk_id",
      "toKey": "chunk_id",
      "transform": "经营引用"
    }
  ],
  "filters": {
    "compliance": "dws_trade_compliance",
    "market": "dws_market_signals",
    "operations": "dws_trade_operations"
  },
  "rules": [
    {
      "id": "source",
      "code": "DQ-001",
      "severity": "critical",
      "name": "引用来源缺失",
      "dimension": "来源完整性",
      "owner": "知识资料管理员",
      "consumer": "RAG 知识检索",
      "route": "rag/compliance",
      "path": [
        "ods_industry_document",
        "dwd_knowledge_chunk",
        "dws_trade_compliance",
        "ads_rag_citations"
      ],
      "fields": [
        "source_ref",
        "source_ref",
        "source_ref",
        "source_ref"
      ],
      "consequence": "资料没有可追溯出处，当前演练将该行排除在可引用知识之外。",
      "remediation": "核对原资料与版本，补齐来源引用后复核。",
      "downstream": "可引用的行业资料",
      "fixLabel": "补齐来源并复核",
      "field": "source_ref"
    },
    {
      "id": "country",
      "code": "DQ-002",
      "severity": "warning",
      "name": "线索国家编码未归一",
      "dimension": "字段标准化",
      "owner": "营销运营人员",
      "consumer": "AI 数字营销",
      "route": "marketing",
      "path": [
        "ods_marketing_lead",
        "dwd_lead_profile",
        "dws_market_signals",
        "ads_campaign_insight"
      ],
      "fields": [
        "country",
        "country_code",
        "country_code",
        "country_code"
      ],
      "consequence": "未识别的国家码进入待修区，对应询盘暂无法归入目标市场。",
      "remediation": "按已确认的国家映射将三位码转换为两位码。",
      "downstream": "已归类市场的询盘",
      "fixLabel": "归一国家码并复核",
      "field": "country"
    },
    {
      "id": "event",
      "code": "DQ-003",
      "severity": "warning",
      "name": "渠道回调事件重复",
      "dimension": "事件键唯一性",
      "owner": "渠道运维人员",
      "consumer": "AI 分析决策",
      "route": "analysis",
      "path": [
        "ods_channel_event",
        "dwd_session_event",
        "dws_trade_operations",
        "ads_operating_metrics"
      ],
      "fields": [
        "event_id",
        "event_id",
        "event_id",
        "event_id"
      ],
      "consequence": "同一渠道事件重复入账会抬高会话事件量，影响经营汇总口径。",
      "remediation": "同一渠道与事件编号保留首条，隔离重放记录并保留原始证据。",
      "downstream": "去重后的渠道事件",
      "fixLabel": "隔离重复行并复核",
      "field": "event_id"
    }
  ]
} as const;
