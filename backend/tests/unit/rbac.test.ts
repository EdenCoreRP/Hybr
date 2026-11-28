import { describe, expect, it } from "vitest";
import type { PermissionKey } from "@hybris/shared";
import { NO_RANK, canGrant, canManageUser, canUseRole } from "../../src/modules/rbac/service.js";

const actor = (id: string, rank: number, perms: PermissionKey[] = []) => ({ id, rank, permissions: new Set(perms) });

describe("escalation guards", () => {
  it("nobody manages themselves, even the top grade", () => {
    expect(canManageUser(actor("a", 10), { id: "a", rank: 10 })).toBe(false);
  });

  it("only a strictly higher grade manages a lower one", () => {
    expect(canManageUser(actor("a", 20), { id: "b", rank: 30 })).toBe(true);
    expect(canManageUser(actor("a", 20), { id: "b", rank: 20 })).toBe(false);
    expect(canManageUser(actor("a", 30), { id: "b", rank: 20 })).toBe(false);
  });

  it("members without a grade manage nobody", () => {
    expect(canManageUser(actor("a", NO_RANK), { id: "b", rank: NO_RANK })).toBe(false);
    expect(canManageUser(actor("a", NO_RANK), { id: "b", rank: 50 })).toBe(false);
  });

  it("roles can be handed out only strictly below the actor", () => {
    expect(canUseRole(actor("a", 20), { rank: 30 })).toBe(true);
    expect(canUseRole(actor("a", 20), { rank: 20 })).toBe(false);
    expect(canUseRole(actor("a", 20), { rank: 10 })).toBe(false);
  });

  it("permissions can be granted only by someone who holds them", () => {
    const a = actor("a", 20, ["members.read", "grade.assign"]);
    expect(canGrant(a, ["members.read"])).toBe(true);
    expect(canGrant(a, [])).toBe(true);
    expect(canGrant(a, ["members.read", "permission.manage"])).toBe(false);
  });
});
