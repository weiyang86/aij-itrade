# Customer Workspace Schema

## Owner and boundary

`ClientWorkspace*` is the customer-tenant data owner. It is distinct from the AIJ project-organization models `OrganizationProfile` / `ProjectProfile` and from administrator RBAC (`SysRole` / `SysPermission`). Customer identity attaches through `MemberUser`; no administrator user or role is a Workspace member.

The G10-01 schema adds five models:

| Model | Responsibility | Key constraints |
| --- | --- | --- |
| `ClientWorkspace` | Customer tenant identity, creator and creation idempotency | Unique code; unique creator + idempotency key |
| `ClientWorkspaceRole` | Tenant-local role definition | Unique workspace + code; unique workspace + id for composite membership FK |
| `ClientWorkspacePermission` | Separate customer permission directory | Unique code; never aliases `SysPermission` |
| `ClientWorkspaceRolePermission` | Role-to-customer-permission grants | Unique role + permission pair |
| `ClientWorkspaceMembership` | Member's tenant membership, state and session version | Unique workspace + member; composite FK requires role from the same workspace |

All hard references use `ON DELETE RESTRICT`. Role removal, membership suspension, membership removal, and tenant lifecycle behavior belong to the later service/API card; the schema does not cascade-delete membership, grants, member identity, or tenant data.

## Scope of this card

The initial additive migration is `20261029030000_client_workspace`. It contains only the five customer-tenant models and their indexes/constraints. It does not add invitations or role-history records because NEXT-06 G10-01 through G10-04 do not implement those flows. No enterprise profile, IP, diagnosis, order, entitlement, prompt, source customer, or source Workspace rows were migrated. Project organization remains separate and is not a tenant authorization boundary.

This card adds schema only. It does not add a Workspace controller, context resolver, guard, UI, route, permission grant, or default Workspace seed. G10-02 owns server-trusted request context; G10-03 owns CRUD and role assignment; G10-04 owns the combined HTTP and cross-tenant rejection regression.

## Verification

`pnpm run verify:task -- AF-053` validates/generates Prisma, builds the API, applies the full local migration chain to a new random AF-053 logical test database, repeats deploy and checks status, then exercises unique keys, the same-workspace role foreign key, and delete restrictions with synthetic rows. It never resets or drops a database. The test target is selected only after `db:check -- test` confirms this repository's `127.0.0.1:55433/aij_foundation_test` identity.

Evidence and the exact exit-code ledger are in [AF-053](../execution/AF-053.md) and `.artifacts/verification/AF-053/`.
