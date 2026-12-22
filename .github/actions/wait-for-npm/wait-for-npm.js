export async function waitForNpm(
  name,
  version,
  { fetch = globalThis.fetch, sleep = Bun.sleep, attempts = 40 } = {},
) {
  if (!name || !version) throw new Error("Expected a package name and version")
  const url = `https://registry.npmjs.org/${name.replace("/", "%2f")}`
  const release = `${name}@${version}`

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const signal = AbortSignal.timeout(10_000)
      const response = await fetch(url, {
        headers: {
          Accept: "application/vnd.npm.install-v1+json",
          "Cache-Control": "no-cache",
        },
        signal,
      })
      if (!response.ok) throw new Error(`Registry returned ${response.status}`)

      const metadata = await response.json()
      const tarball = metadata.versions?.[version]?.dist?.tarball
      const latest = metadata["dist-tags"]?.latest
      // Consumers use bun update --latest. A newer release may have overtaken us.
      if (tarball && latest && Bun.semver.satisfies(latest, `>=${version}`)) {
        const download = await fetch(tarball, { method: "HEAD", signal })
        if (download.ok) {
          console.log(`${release} is available on npm (latest: ${latest})`)
          return
        }
        throw new Error(`Tarball returned ${download.status}`)
      }
      console.log(
        `Waiting for ${release} on npm (latest: ${latest ?? "unknown"})`,
      )
    } catch (error) {
      console.log(`Waiting for ${release} on npm (${error.message})`)
    }
    if (attempt < attempts) await sleep(15_000)
  }
  throw new Error(
    `Timed out waiting for ${release} on npm after ${attempts} attempts`,
  )
}

if (import.meta.main) {
  const { name } = await Bun.file("package.json").json()
  await waitForNpm(name, process.env.RELEASE_VERSION)
}
