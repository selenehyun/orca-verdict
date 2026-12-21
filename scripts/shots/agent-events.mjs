export const agentEvents = (stdout = '') => stdout.split('\n').flatMap((line) => {
  try {
    const event = JSON.parse(line)
    return event?.type ? [event] : []
  } catch { return [] }
})
