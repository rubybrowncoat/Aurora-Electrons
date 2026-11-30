// The folder of the database export (`.github/exports`) a check reads its schema and lookup tables from. It is git-ignored, so a scratch tree or a fresh clone has none.
//
// const { requireExports } = require('./lib/exports')
// requireExports() // first line of a check that reads the export: without it, the check reports UNSUPPORTED and ends with exit code 0
const fs = require('fs')
const path = require('path')

const exportsDirectory = path.resolve(__dirname, '..', '..', '.github', 'exports')

// Ends the process the way a check without its fixture does (`UNSUPPORTED  every check: ...`, `0 of 0 checks passed`, exit code 0) when the folder is not there.
const requireExports = () => {
  if (!fs.existsSync(exportsDirectory)) {
    console.log('UNSUPPORTED  every check: .github/exports is not there (it is git-ignored; a scratch tree or a fresh clone does not carry it)')
    console.log('0 of 0 checks passed')
    process.exit(0)
  }
}

module.exports = { requireExports }
