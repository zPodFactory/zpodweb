export type SettingGroup = "Core" | "Retention" | "Feature flags" | "Licenses" | "Custom"
export const SETTING_GROUPS: SettingGroup[] = ["Core", "Retention", "Feature flags", "Licenses", "Custom"]

/** The group a setting shows in, from its name; a name the registry doesn't know is Custom unless
 *  it is a license */
export function settingGroup(name: string, known: boolean): SettingGroup {
  if (name.startsWith("license_")) return "Licenses"
  if (!known) return "Custom"
  if (name.includes("_keep_")) return "Retention"
  if (name.startsWith("ff_")) return "Feature flags"
  return "Core"
}

/** Why a value doesn't fit its type, or null */
export function validateSetting(type: string | undefined, value: string): string | null {
  const v = value.trim()
  switch (type) {
    case "bool":
      return v === "true" || v === "false" ? null : "true or false"
    case "days":
    case "int":
      return /^\d+$/.test(v) ? null : "a whole number"
    case "percent":
      return /^\d+$/.test(v) && Number(v) <= 100 ? null : "a percentage, 0 to 100"
    case "cidr": {
      const m = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/)
      return m && m.slice(1, 5).every((o) => Number(o) <= 255) && Number(m[5]) <= 32 ? null : "a CIDR, like 10.96.0.0/16"
    }
    case "ssh_key":
      return /^(ssh-(rsa|ed25519|dss)|ecdsa-sha2-\S+) [A-Za-z0-9+/=]+/.test(v) ? null : "a public key line (ssh-ed25519 AAAA…)"
    case "level":
      return ["DEBUG", "INFO", "WARNING", "ERROR"].includes(v.toUpperCase()) ? null : "DEBUG, INFO, WARNING or ERROR"
    default:
      return null
  }
}

/** The OpenSSH SHA256 fingerprint of a public key line */
export async function sshFingerprint(line: string): Promise<string | null> {
  const blob = line.trim().split(/\s+/)[1]
  if (!blob) return null
  try {
    const bytes = Uint8Array.from(atob(blob), (c) => c.charCodeAt(0))
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
    return `SHA256:${btoa(String.fromCharCode(...digest)).replace(/=+$/, "")}`
  } catch {
    return null
  }
}
