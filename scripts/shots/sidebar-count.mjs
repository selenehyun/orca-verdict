// Measure the count in Orca's rendered header, including when the name is clipped.
export function projectCountVisible(root, project, count) {
  const label = [...root.querySelectorAll('button[aria-expanded] .truncate')]
    .find(node => node.textContent.includes(project))
  const value = label?.firstChild
  const token = `(${count})`
  const start = value?.textContent?.indexOf(token) ?? -1
  if (!value || start < 0) return false
  const range = root.ownerDocument.createRange()
  range.setStart(value, start)
  range.setEnd(value, start + token.length)
  const countBox = range.getBoundingClientRect()
  const labelBox = label.getBoundingClientRect()
  // Leave room for the ellipsis when the native title overflows.
  const reserve = label.scrollWidth > label.clientWidth ? parseFloat(getComputedStyle(label).fontSize) : 0
  return countBox.width > 0 && countBox.left >= labelBox.left && countBox.right <= labelBox.right - reserve
}
