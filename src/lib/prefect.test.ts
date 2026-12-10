import { describe, expect, it } from "vitest"
import { prefectBase, prefectUiRoot } from "./prefect"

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

describe("prefectUiRoot", () => {
  it("opens the new UI under /v2 from Prefect 3.8 on, where it is the default", () => {
    expect(prefectUiRoot("http://a:8060", "3.8.8")).toBe("http://a:8060/v2")
    expect(prefectUiRoot("http://a:8060", "3.8.0")).toBe("http://a:8060/v2")
    expect(prefectUiRoot("http://a:8060", "3.10.1")).toBe("http://a:8060/v2")
  })
  it("keeps the root before Prefect 3.8", () => {
    expect(prefectUiRoot("http://a:8060", "3.7.2")).toBe("http://a:8060")
    expect(prefectUiRoot("http://a:8060", "2.20.0")).toBe("http://a:8060")
  })
  it("assumes the new UI when the version is not known", () => {
    expect(prefectUiRoot("http://a:8060", null)).toBe("http://a:8060/v2")
    expect(prefectUiRoot("http://a:8060", " ")).toBe("http://a:8060/v2")
  })
  it("does not add /v2 twice, and stays empty without a base", () => {
    expect(prefectUiRoot("http://a:8060/v2", "3.8.8")).toBe("http://a:8060/v2")
    expect(prefectUiRoot("", "3.8.8")).toBe("")
  })
})
