"use strict";
const DICTIONARY_PERMISSION = "admin.dict.manage";
const DICTIONARY_DEFINITION = Object.freeze({ code: DICTIONARY_PERMISSION, name: "AIJ 字典管理", action: "manage-dictionaries", path: "/api/admin/dicts" });
module.exports = { DICTIONARY_PERMISSION, DICTIONARY_DEFINITION };
