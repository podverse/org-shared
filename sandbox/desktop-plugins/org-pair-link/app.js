'use strict'

const plugin = require('@opencode/plugin')
const { registerPairLinkApp } = require('./pair-link.js')

module.exports = plugin.defineApp((ctx) => {
  registerPairLinkApp(ctx)
})
