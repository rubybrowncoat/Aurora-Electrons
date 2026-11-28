export const state = () => {
  return {
    active: false,

    text: 'Action Successful',
    prose: null,
    color: 'success',
  }
}

export const mutations = {
  setActive (state, status) {
    state.active = status
  },

  setText (state, text) {
    state.text = text
    state.prose = null
  },

  setProse (state, prose) {
    state.prose = prose
  },

  setColor (state, color) {
    state.color = color
  },
}

export const actions = {
  activateSnackbar ({ commit }, snackbar = {}) {
    if (Object.prototype.hasOwnProperty.call(snackbar, 'prose')) {
      commit('setProse', snackbar.prose)
    } else if (Object.prototype.hasOwnProperty.call(snackbar, 'text')) {
      commit('setText', snackbar.text)
    }

    if (Object.prototype.hasOwnProperty.call(snackbar, 'color')) {
      commit('setColor', snackbar.color)
    }

    commit('setActive', true)
  },
}
