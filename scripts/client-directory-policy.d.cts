export const CLIENT_DIRECTORY_READ_PERMISSION: "admin.client.read";
export const CLIENT_DIRECTORY_READ_DEFINITION: Readonly<{
  code: "admin.client.read";
  name: "客户账号只读查询";
  action: "read-client-directory";
  path: "/api/admin/clients";
}>;
