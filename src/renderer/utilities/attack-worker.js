import { readAttackReport, validateAttackRequest, verifyAttackReport } from './attack-report'
import { runAttackTrials } from './attack-trials'

// A report's results are evidence to compare, never the source of the displayed totals.
self.onmessage = ({ data }) => {
  try {
    const request = data.text == null ? data.request : readAttackReport(data.text)
    if (data.text == null) validateAttackRequest(request)
    let last = 0
    const outcome = runAttackTrials(request, {
      progress (done, total) {
        const now = performance.now()
        if (done !== total && now - last < 100) return
        self.postMessage({ done, total })
        last = now
      },
    })
    if (data.text != null) verifyAttackReport(data.text, outcome)
    self.postMessage({ request: data.text == null ? null : request, outcome })
  } catch (error) {
    self.postMessage({ error: error instanceof RangeError ? error.message : 'The attack could not be calculated. Check the ship and weapon inputs.' })
  }
}
