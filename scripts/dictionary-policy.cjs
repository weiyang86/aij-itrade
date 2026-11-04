"use strict";
const DICTIONARY_PERMISSION = "admin.dict.manage";
const DICTIONARY_DEFINITION = Object.freeze({ code: DICTIONARY_PERMISSION, name: "AIJ 字典管理", action: "manage-dictionaries", path: "/api/admin/dicts" });
const DICTIONARY_READ_PERMISSION = "admin.dict.read";
const DICTIONARY_READ_DEFINITION = Object.freeze({ code: DICTIONARY_READ_PERMISSION, name: "AIJ 字典查询", action: "read-dictionaries", path: "/api/admin/dicts" });
module.exports = { DICTIONARY_PERMISSION, DICTIONARY_DEFINITION, DICTIONARY_READ_PERMISSION, DICTIONARY_READ_DEFINITION };
