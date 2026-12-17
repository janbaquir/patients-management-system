import { describe, expect, it } from "vitest";
import { can, PERMISSIONS } from "./permissions.js";

describe("can", () => {
  it.each(PERMISSIONS.admin)("lets admin %s", (permission) => {
    expect(can("admin", permission)).toBe(true);
  });

  it("lets user read only", () => {
    expect(can("user", "patients:read")).toBe(true);
    expect(can("user", "patients:create")).toBe(false);
    expect(can("user", "patients:update")).toBe(false);
    expect(can("user", "patients:delete")).toBe(false);
  });
});
