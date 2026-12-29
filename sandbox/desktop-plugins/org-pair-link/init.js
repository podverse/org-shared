'use strict'

const plugin = require('@opencode/plugin')
const ui = require('@opencode/ui')
const { registerPairLinkHandler } = require('./pair-link.js')

module.exports = plugin.defineWindow((ctx) => {
  registerPairLinkHandler(ctx, { ui })
})
