// The microphone for voice input. Null means the system default. The choice stays on this computer.
const KEY = 'microphone'
const readable = (label) => label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '')

export function readMicChoice(storage = globalThis.localStorage) {
  try {
    const { deviceId, label } = JSON.parse(storage.getItem(KEY)) ?? {}
    return typeof deviceId === 'string' && deviceId ? { deviceId, label: String(label ?? '') } : null
  } catch {
    return null
  }
}

export function saveMicChoice(choice, storage = globalThis.localStorage) {
  try {
    if (choice) storage.setItem(KEY, JSON.stringify({ deviceId: choice.deviceId, label: choice.label }))
    else storage.removeItem(KEY)
  } catch {}
}

// Another USB port gives the same microphone a new id, so its name counts when only one device has it.
export function findMicrophone(devices, choice) {
  if (!choice) return null
  const same = devices.find((d) => d.deviceId === choice.deviceId)
  if (same) return same
  const named = choice.label ? devices.filter((d) => d.label === choice.label) : []
  return named.length === 1 ? named[0] : null
}

// Skydive is asked for a microphone by name. Part of a name is enough when only one fits.
export function matchMicrophone(rows, wanted) {
  const plain = (name) => name.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
  const name = plain(String(wanted ?? ''))
  if (!name || name === 'default') return { deviceId: '', name: 'default' }
  const exact = rows.filter((row) => plain(row.name) === name)
  const found = exact.length ? exact : rows.filter((row) => plain(row.name).includes(name))
  return found.length === 1 ? found[0] : null
}

// Chromium adds the USB vendor and product id. Show it only when two names would look the same.
export function micOptions(devices) {
  const names = devices.map((d) => readable(d.label))
  return devices.map(({ deviceId, label }, i) => ({
    deviceId,
    name: names.indexOf(names[i]) === names.lastIndexOf(names[i]) ? names[i] : label,
  }))
}
