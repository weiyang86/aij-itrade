"use strict";

// Dedicated read privilege for the project-scoped client identity projection.
const CLIENT_DIRECTORY_READ_PERMISSION = "admin.client.read";
const CLIENT_DIRECTORY_READ_DEFINITION = Object.freeze({
  code: CLIENT_DIRECTORY_READ_PERMISSION,
  name: "客户账号只读查询",
  action: "read-client-directory",
  path: "/api/admin/clients"
});

module.exports = { CLIENT_DIRECTORY_READ_PERMISSION, CLIENT_DIRECTORY_READ_DEFINITION };
