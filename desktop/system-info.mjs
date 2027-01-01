// Facts about this computer for the person's questions. Everything here can be read
// without administrator rights, and only when the model asks for it.
import { execFile } from 'node:child_process'
import { readFile, readdir, statfs as readStatfs } from 'node:fs/promises'
import { createRequire } from 'node:module'
import nodeOs from 'node:os'
import { basename, join } from 'node:path'

const gb = (bytes) => Math.round((bytes / 1024 ** 3) * 10) / 10
const DRIVE_FIXED = 3

// A network drive that is offline can block for a long time, so list local drives only.
function windowsDrives() {
  const kernel32 = createRequire(import.meta.url)('koffi').load('kernel32.dll')
  const present = kernel32.func('uint32_t __stdcall GetLogicalDrives()')()
  const typeOf = kernel32.func('uint32_t __stdcall GetDriveTypeW(str16 root)')
  return Array.from({ length: 26 }, (_, i) => i)
    .filter((i) => present & (1 << i))
    .map((i) => String.fromCharCode(65 + i) + ':\\')
    .filter((root) => typeOf(root) === DRIVE_FIXED)
}

function windowsBattery() {
  const kernel32 = createRequire(import.meta.url)('koffi').load('kernel32.dll')
  // SYSTEM_POWER_STATUS: line status, battery flag, percent, then fields that are not needed here.
  const status = Buffer.alloc(12)
  if (!kernel32.func('bool __stdcall GetSystemPowerStatus(_Out_ uint8_t *status)')(status)) throw Error('unavailable')
  const [line, flag, percent] = status
  const NO_BATTERY = 128, UNKNOWN = 255
  if (flag === UNKNOWN || (flag & NO_BATTERY) || percent === UNKNOWN) return null
  return { percent, pluggedIn: line === 1 }
}

async function linuxBattery(root = '/sys/class/power_supply') {
  const name = (await readdir(root)).find((entry) => entry.startsWith('BAT'))
  if (!name) return null
  const read = async (field) => (await readFile(join(root, name, field), 'utf8')).trim()
  return { percent: Number(await read('capacity')), pluggedIn: (await read('status')) !== 'Discharging' }
}

async function macBattery(run) {
  const text = await run('/usr/bin/pmset', ['-g', 'batt'])
  const percent = /InternalBattery.*?(\d+)%/.exec(text)?.[1]
  return percent ? { percent: Number(percent), pluggedIn: !text.includes("'Battery Power'") } : null
}

const runProgram = (file, args) =>
  new Promise((resolve, reject) =>
    execFile(file, args, { windowsHide: true, timeout: 5000, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) =>
      error ? reject(error) : resolve(stdout),
    ),
  )

// Chromium reports "ANGLE (NVIDIA, NVIDIA GeForce RTX 5090 (0x00002B85) Direct3D11 …, D3D11)".
function graphicsName(renderer) {
  const text = String(renderer ?? '').trim()
  const inner = /^ANGLE \([^,]+, (.+)\)$/.exec(text)?.[1] ?? text
  return inner
    .replace(/^ANGLE Metal Renderer: /, '')
    .replace(/,[^,]*$/, '')
    .replace(/ \(0x[0-9a-f]+\).*$/i, '')
    .replace(/ Direct3D.*$/, '')
    .trim()
}

function windowsProcesses(text) {
  return text.split(/\r?\n/).flatMap((line) => {
    const cells = [...line.matchAll(/"([^"]*)"/g)].map((match) => match[1])
    const kb = Number(cells[4]?.replace(/\D/g, ''))
    return cells[0] && kb ? [{ name: cells[0], kb }] : []
  })
}

function unixProcesses(text) {
  return text.split('\n').flatMap((line) => {
    const [, kb, command] = /^\s*(\d+)\s+(.+?)\s*$/.exec(line) ?? []
    return Number(kb) ? [{ name: basename(command), kb: Number(kb) }] : []
  })
}

export function createSystemInfo({
  platform = process.platform,
  os = nodeOs,
  systemVersion = () => os.release(),
  statfs = readStatfs,
  drives = async () => (platform === 'win32' ? windowsDrives() : ['/']),
  graphics = async () => '',
  displays = () => [],
  run = runProgram,
  battery = { win32: windowsBattery, darwin: () => macBattery(run) }[platform] ?? linuxBattery,
  timeout = 4000,
} = {}) {
  // One part that hangs or fails must not hide the others.
  async function attempt(read, otherwise) {
    let timer
    try {
      const late = new Promise((_, reject) => (timer = setTimeout(reject, timeout, Error('timeout'))))
      return await Promise.race([(async () => read())(), late])
    } catch {
      return otherwise
    } finally {
      clearTimeout(timer)
    }
  }

  async function disks() {
    const roots = await attempt(drives, [])
    const found = await Promise.all(
      roots.map((drive) =>
        attempt(async () => {
          const { bsize, blocks, bavail } = await statfs(drive)
          return { drive, totalGB: gb(blocks * bsize), freeGB: gb(bavail * bsize) }
        }, null),
      ),
    )
    return found.filter(Boolean)
  }

  async function computer() {
    const [disk, renderer, power] = await Promise.all([disks(), attempt(graphics, ''), attempt(battery, undefined)])
    const processors = os.cpus()
    const name = platform === 'darwin' ? 'macOS' : os.version()
    return {
      system: `${name} (${systemVersion()})`,
      computerName: os.hostname(),
      processor: { name: processors[0]?.model.trim() || 'unavailable', threads: processors.length, architecture: os.arch() },
      memory: { totalGB: gb(os.totalmem()), availableGB: gb(os.freemem()) },
      graphics: graphicsName(renderer) || 'unavailable',
      disks: disk,
      battery: power === undefined ? 'unavailable' : (power ?? 'none'),
      displays: displays(),
      hoursSinceStart: Math.round(os.uptime() / 360) / 10,
      localTime: new Date().toString(),
    }
  }

  function network() {
    const adapters = Object.entries(os.networkInterfaces()).flatMap(([name, list]) => {
      const addresses = list.filter((entry) => !entry.internal && entry.family === 'IPv4').map((entry) => entry.address)
      return addresses.length ? [{ name, addresses }] : []
    })
    return { computerName: os.hostname(), adapters }
  }

  async function processes() {
    const list =
      platform === 'win32'
        ? windowsProcesses(
            await run(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tasklist.exe'), ['/fo', 'csv', '/nh']),
          )
        : unixProcesses(await run('/bin/ps', ['-axo', 'rss=,comm=']))
    const apps = new Map()
    for (const { name, kb } of list) {
      const app = apps.get(name) ?? { name, processes: 0, kb: 0 }
      app.processes++
      app.kb += kb
      apps.set(name, app)
    }
    return {
      memory: { totalGB: gb(os.totalmem()), availableGB: gb(os.freemem()) },
      byMemory: [...apps.values()]
        .sort((a, b) => b.kb - a.kb)
        .slice(0, 12)
        .map(({ name, processes, kb }) => ({ name, processes, memoryMB: Math.round(kb / 1024) })),
    }
  }

  const topics = { computer, network, processes }
  return {
    async read(topic) {
      if (!Object.hasOwn(topics, topic)) throw Error('Unknown topic.')
      return topics[topic]()
    },
  }
}
