import { expect, mock, test } from "bun:test"
import { waitForNpm } from "./wait-for-npm"

const tarball = "https://registry.npmjs.org/@tscircuit/core/-/core-0.0.10.tgz"
const manifest = (latest, versions = { "0.0.10": { dist: { tarball } } }) =>
  Response.json({ "dist-tags": { latest }, versions })

test("waits for the exact release, latest tag and downloadable tarball", async () => {
  const responses = [
    new Response(null, { status: 503 }),
    manifest("0.0.10", {}),
    manifest("0.0.9"),
    manifest("0.0.10"),
    new Response(null, { status: 404 }),
    manifest("0.0.10"),
    new Response(null, { status: 200 }),
  ]
  const fetch = mock(() => responses.shift())
  const sleep = mock(() => {})
  await waitForNpm("@tscircuit/core", "0.0.10", { fetch, sleep, attempts: 5 })
  expect(fetch.mock.calls[0][0]).toBe(
    "https://registry.npmjs.org/@tscircuit%2fcore",
  )
  expect(fetch.mock.calls[6][0]).toBe(tarball)
  expect(fetch.mock.calls[6][1].method).toBe("HEAD")
  expect(sleep).toHaveBeenCalledTimes(4)
})

test("accepts a newer latest tag if the requested release is available", async () => {
  const fetch = mock((url) =>
    url === tarball ? new Response() : manifest("0.0.11"),
  )
  await waitForNpm("example", "0.0.10", { fetch, attempts: 1 })
  expect(fetch.mock.calls[0][0]).toBe("https://registry.npmjs.org/example")
})

test("fails after bounded retries if npm never serves the release", async () => {
  const fetch = mock(() => manifest("0.0.11", {}))
  const sleep = mock(() => {})
  await expect(
    waitForNpm("example", "0.0.10", { fetch, sleep, attempts: 2 }),
  ).rejects.toThrow("Timed out waiting for example@0.0.10")
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(sleep).toHaveBeenCalledTimes(1)
})
