// The errors of a check's pages as the message of its failed check, so that the gate's log keeps their text: how many there were, and each one's step and text. `errors` are { step, text }.
//
// The gate keeps at most ten lines of a failed script, those with FAIL or "Error", cut at 200 characters (scripts/check-all.js). A text goes in pieces that each stay below that, the first on the line of the check itself.
const ERRORS = 3
const PIECE = 105
const PIECES = 3

const errorsTold = (errors) => errors.slice(0, ERRORS).flatMap(({ step, text }, index) => {
  const pieces = text.replace(/\s+/g, ' ').trim().match(new RegExp(`.{1,${PIECE}}`, 'g')) || ['(no text)']

  return pieces.slice(0, PIECES).map((piece, at) => `Error ${index + 1} of ${errors.length}${at ? ', further' : ` at "${step.slice(0, 40)}"`}: ${piece}`)
}).join('\n')

module.exports = { errorsTold }
