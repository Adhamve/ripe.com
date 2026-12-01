import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements, ownerAc } from "better-auth/plugins/organization/access";

// What can be done in an account. Better Auth enforces organization, member and
// invitation rules itself; our own resources are checked with `can()` below.
export const statements = {
  ...defaultStatements,
  workspace: ["create", "update", "delete"],
  lead: ["create", "read", "update", "delete", "assign"],
  campaign: ["create", "update", "approve", "delete"],
  playbook: ["update"],
  report: ["read"],
} as const;

export const ac = createAccessControl(statements);

export const owner = ac.newRole({
  ...ownerAc.statements,
  workspace: ["create", "update", "delete"],
  lead: ["create", "read", "update", "delete", "assign"],
  campaign: ["create", "update", "approve", "delete"],
  playbook: ["update"],
  report: ["read"],
});

export const manager = ac.newRole({
  ...adminAc.statements,
  workspace: ["create", "update"],
  lead: ["create", "read", "update", "delete", "assign"],
  campaign: ["create", "update", "approve"],
  playbook: ["update"],
  report: ["read"],
});

export const rep = ac.newRole({
  lead: ["create", "read", "update"],
  campaign: ["create", "update"],
  report: ["read"],
});

export const caller = ac.newRole({
  lead: ["read", "update"],
});

export const roles = { owner, manager, rep, caller } as const;
export type RoleName = keyof typeof roles;

export const ROLE_INFO: Record<RoleName, { label: string; description: string }> = {
  owner: { label: "Owner", description: "Everything, including billing and deleting the account." },
  manager: { label: "Manager", description: "Runs clients and campaigns, invites people, approves messages." },
  rep: { label: "Rep", description: "Works leads and builds campaigns." },
  caller: { label: "Caller", description: "Works the call queue and logs outcomes." },
};

export const INVITABLE_ROLES: RoleName[] = ["manager", "rep", "caller"];

type Permissions = { [K in keyof typeof statements]?: (typeof statements)[K][number][] };

export function isRoleName(value: unknown): value is RoleName {
  return typeof value === "string" && value in roles;
}

// A member can hold several comma-separated roles; any one granting the permission is enough.
export function can(roleValue: string | null | undefined, permissions: Permissions): boolean {
  if (!roleValue) return false;
  return roleValue
    .split(",")
    .map((r) => r.trim())
    .filter(isRoleName)
    .some((r) => roles[r].authorize(permissions as never).success);
}
