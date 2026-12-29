import { registerHooks } from 'node:module'

registerHooks({ resolve: (name, from, next) => {
  try { return next(name, from) } catch (error) {
    if (!['ERR_MODULE_NOT_FOUND', 'ERR_UNSUPPORTED_DIR_IMPORT'].includes(error.code) || !/^\.\.?\//.test(name)) throw error
    return next(name + '.ts', from)
  }
} })
