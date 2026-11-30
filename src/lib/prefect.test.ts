import { describe, expect, it } from "vitest"
import { prefectBase } from "./prefect"

describe("prefectBase", () => {
  it("takes the .env value over the factory's", () => {
    expect(prefectBase("http://a:8060/", "http://b:8060")).toBe("http://a:8060")
  })
  it("falls back to what the factory reports", () => {
    expect(prefectBase("", "http://172.16.42.192:8060/")).toBe("http://172.16.42.192:8060")
    expect(prefectBase(undefined, "http://b:8060")).toBe("http://b:8060")
  })
  it("is empty when neither is known", () => {
    expect(prefectBase(" ", null)).toBe("")
  })
})
