import { describe, expect, it } from "vitest"
import { settingGroup, sshFingerprint, validateSetting } from "./settings"

describe("settings", () => {
  it("groups by name", () => {
    expect(settingGroup("zpodfactory_metrics_keep_5m_days", true)).toBe("Retention")
    expect(settingGroup("ff_usage_collect", true)).toBe("Feature flags")
    expect(settingGroup("zpodfactory_host", true)).toBe("Core")
    expect(settingGroup("license_nsx-4_enterprise", false)).toBe("Licenses")
    expect(settingGroup("ff_zpod_vcf91_subnet", false)).toBe("Custom")
  })
  it("validates typed values", () => {
    expect(validateSetting("days", "14")).toBeNull()
    expect(validateSetting("days", "-1")).not.toBeNull()
    expect(validateSetting("bool", "yes")).not.toBeNull()
    expect(validateSetting("cidr", "10.96.0.0/16")).toBeNull()
    expect(validateSetting("cidr", "10.960.0.0/16")).not.toBeNull()
    expect(validateSetting("percent", "101")).not.toBeNull()
    expect(validateSetting(undefined, "anything")).toBeNull()
  })
  it("fingerprints an ssh key like ssh-keygen -l", async () => {
    // blob = base64("abc"): SHA256 of "abc" is ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0
    expect(await sshFingerprint("ssh-ed25519 YWJj test")).toBe("SHA256:ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0")
  })
})
