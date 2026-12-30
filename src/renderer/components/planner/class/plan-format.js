import countFormat from '../../../mixins/count-format'
import { UNKNOWN_TEXT, isKnownNumber, roundToDecimal, separatedNumber } from '../../../utilities/math'

// Numbers in the tables of the Class Planner, where every value of a column has the same decimals so that the digits line up.
export default {
  mixins: [countFormat],
  methods: {
    // A dash for a value that is not known.
    padded(value, digits = 0) {
      return isKnownNumber(value) ? separatedNumber(roundToDecimal(value, digits).toFixed(digits), this.separator) : UNKNOWN_TEXT
    },
    // A change with its sign.
    signed(change, digits = 0) {
      return `${change > 0 ? '+' : '−'}${this.padded(Math.abs(change), digits)}`
    },
  },
}
