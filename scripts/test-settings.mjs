// Direct worker fixtures use the default, with optional features off.
export const offSettings = { get: async () => false, onDidChange: () => ({ dispose() {} }) }
