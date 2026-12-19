interface SystemInfo {
  platform?: string
  system?: string
  model?: string
  brand?: string
  version?: string
  appVersion?: string
  SDKVersion?: string
  appName?: string
}

interface ProbeClipboard {
  success(): void
  fail(): void
  text?: string
  data?: string
}

declare const HOST_API: {
  SDKVersion?: string
  version?: string
  getDeviceInfo?(): SystemInfo
  getAppBaseInfo?(): SystemInfo
  getSystemInfoSync(): SystemInfo
  setClipboard(options: ProbeClipboard): void
  setClipboardData(options: ProbeClipboard): void
}
declare const PLATFORM_ID: string
type ViewData = { title: string; result: string; status: string }
declare function Page(
  options: {
    data: ViewData
    onLoad(): void
    confirmDevice(): void
    run(confirmed: boolean): void
    copy(): void
  } & ThisType<{
    data: ViewData
    setData(data: Partial<ViewData>): void
    run(confirmed: boolean): void
  }>,
): void

// The generator binds these two identifiers to the native host and platform.
const host = HOST_API
const platform = PLATFORM_ID

function check<T>(read: () => T | undefined, exercise: (api: T) => boolean) {
  try {
    const api = read()

    if (typeof api === 'undefined') {
      return 'absent'
    }

    if (typeof api !== 'function') {
      return 'invalid'
    }

    return exercise(api) ? 'pass' : 'invalid'
  } catch {
    return 'error'
  }
}

function additionalChecks() {
  return {
    // Avoid network requests and permission prompts. Only check callability.
    fetch: check(
      () => (typeof fetch === 'undefined' ? undefined : fetch),
      () => true,
    ),
    WeakRef: check(
      () => (typeof WeakRef === 'undefined' ? undefined : WeakRef),
      function (Ref) {
        const value = {}

        return new Ref(value).deref() === value
      },
    ),
    AggregateError: check(
      () =>
        typeof AggregateError === 'undefined' ? undefined : AggregateError,
      function (Group) {
        const error = new Group([42], 'sample')

        return error.message === 'sample' && error.errors[0] === 42
      },
    ),
  }
}

function measure() {
  return {
    ...additionalChecks(),
    TextEncoder: check(
      () => (typeof TextEncoder === 'undefined' ? undefined : TextEncoder),
      function (Encoder) {
        const bytes = new Encoder().encode('A\u20ac')

        return (
          bytes.length === 4 &&
          bytes[0] === 65 &&
          bytes[1] === 226 &&
          bytes[2] === 130 &&
          bytes[3] === 172
        )
      },
    ),
    TextDecoder: check(
      () => (typeof TextDecoder === 'undefined' ? undefined : TextDecoder),
      function (Decoder) {
        return (
          new Decoder().decode(new Uint8Array([65, 226, 130, 172])) ===
          'A\u20ac'
        )
      },
    ),
    AbortController: check(
      () =>
        typeof AbortController === 'undefined' ? undefined : AbortController,
      function (Controller) {
        const controller = new Controller()

        if (controller.signal.aborted) {
          return false
        }

        controller.abort()

        return controller.signal.aborted
      },
    ),
    URL: check(
      () => (typeof URL === 'undefined' ? undefined : URL),
      function (Address) {
        const address = new Address('../b?q=1', 'https://example.org/a/')

        return address.href === 'https://example.org/b?q=1'
      },
    ),
    structuredClone: check(
      () =>
        typeof structuredClone === 'undefined' ? undefined : structuredClone,
      function (clone) {
        const value = { items: [42] }
        const copy = clone(value)

        return (
          copy !== value && copy.items !== value.items && copy.items[0] === 42
        )
      },
    ),
  }
}

function systemInfo(): SystemInfo {
  if (platform === 'mp-weixin' && host.getDeviceInfo && host.getAppBaseInfo) {
    const device = host.getDeviceInfo()
    const app = host.getAppBaseInfo()

    return {
      ...device,
      ...app,
    }
  }

  return host.getSystemInfoSync()
}

function classify(
  info: SystemInfo,
  os: string,
  system: string,
  confirmed: boolean,
) {
  const simulated = /devtools|simulator|emulator|ide\b/i.test(
    [os, system, info.model, info.brand, info.appName].join(' '),
  )
  const mobile = os === 'ios' || os === 'android'
  let environment = confirmed ? 'device' : 'unconfirmed'

  if (simulated || !mobile) {
    environment = 'simulator'
  }

  if (
    platform === 'mp-toutiao' &&
    String(info.appName).toLowerCase() !== 'douyin'
  ) {
    environment = 'other-host'
  }

  return environment
}

// Keep the generated script compatible with hosts that lack nullish coalescing.
function first(...values: (string | undefined)[]) {
  for (const value of values) {
    if (value !== undefined && value !== '') {
      return value
    }
  }

  return ''
}

function sample(confirmed: boolean) {
  const info = systemInfo()
  const os = first(info.platform).toLowerCase()
  const sdk = first(info.SDKVersion, host.SDKVersion)
  const system = first(info.system)
  const client = first(info.appVersion, info.version, host.version)
  const environment = classify(info, os, system, confirmed)
  const numbers = system.match(/\d+(?:\.\d+)*/)

  return {
    schema: 2,
    platform,
    environment,
    os,
    system: numbers ? numbers[0] : '',
    client,
    sdk,
    checks: measure(),
  }
}

Page({
  data: { title: 'Host API probe', result: '', status: '' },
  onLoad() {
    this.run(false)
  },
  confirmDevice() {
    this.run(true)
  },
  run(confirmed) {
    try {
      const record = sample(confirmed)

      this.setData({
        title: `${platform} / ${record.os} / SDK ${record.sdk}`,
        result: JSON.stringify(record),
        status: record.environment,
      })
    } catch {
      this.setData({ result: '', status: 'System information unavailable' })
    }
  },
  copy() {
    const result = this.data.result

    if (result === '') {
      return
    }

    const success = () => {
      this.setData({ status: 'Copied' })
    }
    const fail = () => {
      this.setData({ status: 'Select the JSON below to copy it' })
    }
    const options: ProbeClipboard = { success, fail }

    try {
      if (platform === 'mp-alipay') {
        options.text = result
        host.setClipboard(options)
      } else {
        options.data = result
        host.setClipboardData(options)
      }
    } catch {
      options.fail()
    }
  },
})
