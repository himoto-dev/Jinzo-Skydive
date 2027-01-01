// The app used to be called Open Skydive. Its settings and speech packs live in folders with that name,
// so the first start under the new name carries them over. The old folders stay as they are.
import { cpSync, existsSync, linkSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { basename, join, relative } from 'node:path'

export const APP_NAME = 'Jinzo-Skydive'
// Chromium rebuilds these, or a running copy of the old app keeps them locked.
const rebuilt =
  /(cache$|^(blob_storage|crashpad|network|session storage|shared dictionary|extension state|lockfile|lock)$|^(dips|singleton|declarative_performance))/i
// A half-finished update would replace the old app, not this one.
const unfinished = ['updates', 'pending-upgrade.json']

const copyKept = (from, to, left) =>
  cpSync(from, to, {
    recursive: true,
    filter: (path) => path === from || !(rebuilt.test(basename(path)) || left.includes(relative(from, path))),
  })

// A second name for the same file needs no space, even for a one-gigabyte model.
function linkTree(from, to) {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (entry.isDirectory()) linkTree(join(from, entry.name), join(to, entry.name))
    else if (entry.isFile()) linkSync(join(from, entry.name), join(to, entry.name))
  }
}

// Build everything next to its place first, so a failure never leaves half of it behind.
function carry(from, to, build) {
  const draft = to + '.new'
  try {
    rmSync(draft, { recursive: true, force: true })
    build(from, draft)
    mkdirSync(to, { recursive: true })
    const names = readdirSync(draft).filter((name) => !existsSync(join(to, name)))
    for (const name of names) renameSync(join(draft, name), join(to, name))
    return names.length > 0
  } catch {
    return false
  } finally {
    rmSync(draft, { recursive: true, force: true })
  }
}

export function adoptPreviousName({ appData, voiceRoot, copy = copyKept, platform = process.platform }) {
  const settings = join(appData, APP_NAME)
  // Electron creates this folder, and some caches, before any of our code runs.
  if (existsSync(settings) && readdirSync(settings).some((name) => !rebuilt.test(name))) return false
  // macOS and Linux keep the encryption key under the old app's name, so only Windows can open the old connection.
  const left = platform === 'win32' ? unfinished : [...unfinished, 'connection.json']
  const moves = [
    [join(appData, 'Open Skydive'), settings, (from, to) => copy(from, to, left)],
    [join(voiceRoot, 'open-skydive'), join(voiceRoot, 'jinzo-skydive'), linkTree],
  ]
  return moves.map(([from, to, build]) => existsSync(from) && carry(from, to, build)).some(Boolean)
}
