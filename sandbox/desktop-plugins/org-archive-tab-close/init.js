'use strict'

const plugin = require('@opencode/plugin')
const { registerArchiveTabClose } = require('./archive-tab-close.js')

module.exports = plugin.defineWindow((ctx) => {
  registerArchiveTabClose(ctx)
})
