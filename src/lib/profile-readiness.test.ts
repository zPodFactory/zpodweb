import { describe, expect, it } from "vitest"
import type { ComponentFull, ProfileItem } from "@/types"
import { missingComponents, missingReason } from "./profile-readiness"

const comp = (uid: string, status: string, download_status: string | null) => ({ component_uid: uid, status, download_status }) as ComponentFull

describe("profile readiness", () => {
  const byUid = new Map([comp("esxi-9", "ACTIVE", "COMPLETED"), comp("vcsa-9", "INACTIVE", null), comp("nsx-9", "ACTIVE", "FAILED_CHECKSUM")].map((c) => [c.component_uid, c]))
  it("tells why a component isn't ready", () => {
    expect(missingReason("esxi-9", byUid)).toBeNull()
    expect(missingReason("vcsa-9", byUid)).toBe("disabled")
    expect(missingReason("nsx-9", byUid)).toBe("not downloaded")
    expect(missingReason("zcore-1", byUid)).toBe("unknown")
  })
  it("lists each missing component once", () => {
    const items = [{ component_uid: "esxi-9" }, { component_uid: "vcsa-9" }, { component_uid: "vcsa-9" }] as ProfileItem[]
    expect(missingComponents(items, byUid)).toEqual([{ uid: "vcsa-9", reason: "disabled" }])
  })
})
