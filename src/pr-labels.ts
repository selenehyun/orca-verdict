export const IN_PROGRESS_SETTING = 'inProgressLabels'
/** The labels of the setting's text, as GitHub tells them apart: case does not count. Anything but text is an unread setting. */
export function inProgressLabels(setting: unknown): string[] {
  const names = (typeof setting === 'string' ? setting : 'WIP, DMG').split(',').map(name => name.trim()).filter(Boolean)
  return [...new Map(names.map(name => [name.toLowerCase(), name])).values()].slice(0, 10)
}
