const { test, expect, afterEach } = require("bun:test")
const fs = require("node:fs").promises
const os = require("node:os")
const path = require("node:path")
const { copyFile, checkLatestVersion } = require("../index.js")

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

test("copyFile does not write error pages when remote template fetch returns HTTP error", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "plop-test-"))
  const prevCwd = process.cwd()
  try {
    process.chdir(tmpDir)
    globalThis.fetch = async () =>
      new Response("404: Not Found", { status: 404 })

    const ok = await copyFile({
      filename: "REMOTE.md",
      url: "https://example.test/missing.md",
      isRemote: true,
    })

    expect(ok).toBe(false)
    await expect(fs.access(path.join(tmpDir, "REMOTE.md"))).rejects.toThrow()
  } finally {
    process.chdir(prevCwd)
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})

test("copyFile rejects path traversal outside the target directory", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "plop-traversal-"))
  const nestedDir = path.join(tmpDir, "project")
  await fs.mkdir(nestedDir, { recursive: true })
  const prevCwd = process.cwd()
  try {
    process.chdir(nestedDir)
    globalThis.fetch = async () => new Response("evil", { status: 200 })

    const ok = await copyFile({
      filename: "../escaped.md",
      url: "https://example.test/file.md",
      isRemote: true,
    })

    expect(ok).toBe(false)
    await expect(fs.access(path.join(tmpDir, "escaped.md"))).rejects.toThrow()
  } finally {
    process.chdir(prevCwd)
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})

test("checkLatestVersion rejects non-OK HTTP responses and missing dist-tags.latest", async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ "dist-tags": {} }), { status: 200 })
  await expect(checkLatestVersion()).rejects.toThrow()

  globalThis.fetch = async () =>
    new Response("Service Unavailable", { status: 503 })
  await expect(checkLatestVersion()).rejects.toThrow()

  globalThis.fetch = async () =>
    new Response(JSON.stringify({ "dist-tags": { latest: "1.2.3" } }), {
      status: 200,
    })
  expect(await checkLatestVersion()).toBe("1.2.3")
})
