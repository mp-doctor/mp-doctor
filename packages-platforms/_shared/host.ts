/**
 * Separate direct APIs from factory().method entries before visiting scripts.
 * @param apis - Published version requirements for one platform.
 * @returns Direct versions and a method index for platforms with instance APIs.
 */
export function hostVersions(apis: Record<string, string>) {
  const instanceVersions = new Map<string, Map<string, string>>()
  const versions = { ...apis }

  for (const [name, version] of Object.entries(apis)) {
    const [factory, method] = name.split('().')

    if (factory !== undefined && method !== undefined) {
      const factories =
        instanceVersions.get(method) ?? new Map<string, string>()

      factories.set(factory, version)
      instanceVersions.set(method, factories)
      delete versions[name]
    }
  }

  return instanceVersions.size
    ? { versions, instanceVersions }
    : { versions: apis }
}
