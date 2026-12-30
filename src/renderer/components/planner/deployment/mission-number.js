import PlanNumber from '../class/PlanNumber.vue'

// A figure of the mission, typed, taken once typing rests as every planner figure is. An empty field is a figure that is not stated, and gives null where `PlanNumber` would refuse it.
export default {
  name: 'MissionNumber',
  extends: PlanNumber,
  methods: {
    read(text) {
      return String(text ?? '').trim() === '' ? { value: null } : PlanNumber.methods.read.call(this, text)
    },
  },
}
