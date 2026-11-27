const stack = []
// Help surfaces whose open waits on the shared delay.
const pending = new Set()
const takenTaps = new WeakSet()
let listening = false
let routed = false

// The delays both help shells share: the pointer or keyboard focus waits this long before a surface opens, and a surface outlasts the pointer and focus by this grace period, so the pointer can cross the gap between the activator and the surface.
export const HELP_OPEN_DELAY = 350
export const HELP_CLOSE_DELAY = 120

const onEscape = (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  // An open still waiting on its delay is dropped, and the hover or focus that started it does not bring it up later.
  for (const waiting of [...pending]) waiting.helpCancelOpen()
  let surface = stack[stack.length - 1]

  if (surface && surface.containsHelpInteraction) {
    const focus = document.activeElement

    // Vuetify keeps its own persistent, dependent-menu and focus-return behaviour.
    for (const overlay of stack) {
      if (overlay.containsHelpInteraction && (overlay.containsHelpInteraction(event.target) || overlay.containsHelpInteraction(focus))) return
    }
    surface = null
    for (let i = stack.length - 1; i >= 0; i--) {
      if (typeof stack[i].onHelpEscape === 'function') { surface = stack[i]; break }
    }
  }

  if (!surface || typeof surface.onHelpEscape !== 'function') return
  if (surface.onHelpEscape(event) !== true) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

// A press outside an open help surface, and outside the help opened from inside it, dismisses that surface.
const onPress = (event) => {
  for (const surface of [...stack].reverse()) {
    if (surface.helpDismiss && !surface.helpContains(event.target)) surface.helpDismiss(false)
  }
}

const listen = () => {
  if (listening || typeof document === 'undefined') return
  document.addEventListener('keydown', onEscape, true)
  document.addEventListener('pointerdown', onPress, true)
  listening = true
}

// A help surface of the app's chrome outlives the page it was opened on, so a new route closes every one and drops every pending open.
const watchRoutes = (router) => {
  if (routed || !router) return
  routed = true
  router.afterEach((to, from) => {
    if (to.path === from.path) return
    for (const waiting of [...pending]) waiting.helpCancelOpen()
    for (const surface of [...stack].reverse()) if (surface.helpDismiss) surface.helpDismiss(false)
  })
}

export const pushHelpSurface = (surface) => {
  const index = stack.indexOf(surface)
  if (index !== -1) stack.splice(index, 1)
  stack.push(surface)
  listen()
}

export const removeHelpSurface = (surface) => {
  const index = stack.indexOf(surface)
  if (index !== -1) stack.splice(index, 1)
}

export const isTopHelpSurface = (surface) => stack.length === 0 || stack[stack.length - 1] === surface

// The trigger policy of both help shells (HelpTooltip passive, HelpPopover structured). A shell keeps `open` as the v-model of its Vuetify surface, refers to that surface as `surface`, binds `helpListeners()` on its activator and opens nothing on its own: Vuetify's own open-on-hover, open-on-focus and open-on-click stay off.
// A mouse over the activator, or keyboard focus on it, opens the surface after the shared delay; the pointer on the content, focus inside it and an open surface opened from inside it hold it; once nothing holds it, it closes after the grace period. A mouse click neither opens nor closes one, and focus that a press gave the activator neither opens nor holds it. A tap (touch or pen) on a dedicated help hit toggles the surface and keeps it open until it is dismissed; an action's tooltip does not open on tap. An explicit open from the keyboard also keeps the surface open. A dismissal (Escape, a press outside, a second tap, a new route) closes it at once, and a channel still on the surface when it was dismissed opens it again only after the pointer has left the activator, or focus has left the activator and the content.
export const helpTrigger = {
  data () { return { open: false } },
  created () {
    this.helpState = { activator: false, content: false, focus: false, inside: false, pressed: false, pinned: false, hoverArmed: true, focusArmed: true, timer: 0, frame: 0, bound: null, listeners: null }
  },
  watch: {
    open (value) {
      if (value) {
        pushHelpSurface(this)
        this.$nextTick(this.helpBindContent)
        return
      }
      const state = this.helpState

      removeHelpSurface(this)
      this.helpClear()
      cancelAnimationFrame(state.frame)
      state.pinned = false
      state.content = false
      state.inside = false
      this.helpReleaseOwners()
    },
  },
  mounted () { this.helpBindClick() },
  updated () { this.helpBindClick() },
  beforeDestroy () {
    this.helpClear()
    cancelAnimationFrame(this.helpState.frame)
    this.helpUnbindContent()
    if (this.helpState.clickTarget) this.helpState.clickTarget.removeEventListener('click', this.helpClick)
    removeHelpSurface(this)
    this.helpReleaseOwners()
  },
  methods: {
    helpActivator () { return (this.$refs.surface && this.$refs.surface.getActivator()) || null },
    helpContent () { return (this.$refs.surface && this.$refs.surface.$refs.content) || null },
    helpOwns (other) {
      const content = this.helpContent()
      const activator = other !== this && other.helpActivator ? other.helpActivator() : null

      return Boolean(content && activator && content.contains(activator))
    },
    helpContains (target) {
      if (!target || !target.nodeType) return false
      const activator = this.helpActivator()
      const content = this.helpContent()

      return Boolean((activator && activator.contains(target)) || (content && content.contains(target)) || stack.some((other) => other.helpContains && this.helpOwns(other) && other.helpContains(target)))
    },
    helpHeld () {
      const state = this.helpState

      return state.pinned || state.activator || state.content || state.focus || state.inside || stack.some((other) => other.helpHeld && this.helpOwns(other) && other.helpHeld())
    },
    helpWanted () {
      const state = this.helpState

      return !this.disabled && ((state.activator && state.hoverArmed) || (state.focus && state.focusArmed))
    },
    helpClear () {
      clearTimeout(this.helpState.timer)
      this.helpState.timer = 0
      pending.delete(this)
    },
    helpSchedule (opening) {
      const state = this.helpState

      this.helpClear()
      if (opening) pending.add(this)
      state.timer = setTimeout(() => {
        state.timer = 0
        pending.delete(this)
        if (opening ? this.helpWanted() : !this.helpHeld()) this.open = opening
      }, opening ? HELP_OPEN_DELAY : HELP_CLOSE_DELAY)
    },
    // The pointer or focus has come onto the surface: a pending close is cancelled, and a closed surface opens after the delay unless that channel has not left since a dismissal.
    helpEngage () {
      if (this.open) this.helpClear()
      else if (!pending.has(this) && this.helpWanted()) {
        listen()
        watchRoutes(this.$router)
        this.helpSchedule(true)
      }
    },
    // The pointer or focus has left a part of the surface: once nothing holds it, it closes after the grace period, and so does the surface it was opened from.
    helpRelease () {
      if (this.open) {
        if (!this.helpHeld()) this.helpSchedule(false)
      } else if (pending.has(this) && !this.helpWanted()) this.helpClear()
      this.helpReleaseOwners()
    },
    helpReleaseOwners () {
      for (const owner of [...stack]) if (owner.helpRelease && owner.helpOwns && owner.helpOwns(this)) owner.helpRelease()
    },
    // An explicit open (a tap, Enter or Space): at once, and kept until a dismissal.
    helpPin () {
      if (this.disabled) return
      listen()
      watchRoutes(this.$router)
      this.helpClear()
      this.helpState.pinned = true
      this.open = true
    },
    helpTap () {
      if (this.open && this.helpState.pinned) this.helpDismiss(false)
      else this.helpPin()
    },
    // Focus moves into the content once the surface is drawn; only an explicit keyboard open asks for it.
    helpFocusWhenShown (target) {
      const state = this.helpState
      let frames = 0
      const step = () => {
        state.frame = 0
        const element = target()

        if (!this.open) return
        if (element && element.getClientRects().length) element.focus()
        else if (++frames < 30) state.frame = requestAnimationFrame(step)
      }

      cancelAnimationFrame(state.frame)
      state.frame = requestAnimationFrame(step)
    },
    helpDismiss (restoreFocus) {
      const state = this.helpState
      const activator = this.helpActivator()
      const focus = document.activeElement

      if (restoreFocus && activator && activator.isConnected && this.helpContains(focus) && !activator.contains(focus)) activator.focus()
      this.helpClear()
      state.pinned = false
      state.hoverArmed = !state.activator
      state.focusArmed = !this.helpContains(document.activeElement)
      this.open = false
    },
    helpCancelOpen () {
      const state = this.helpState

      this.helpClear()
      if (state.activator) state.hoverArmed = false
      if (state.focus) state.focusArmed = false
    },
    onHelpEscape () {
      this.helpDismiss(true)
      return true
    },
    helpListeners (dedicated = false) {
      const state = this.helpState

      const listeners = {
        pointerenter: (event) => { if (event.pointerType === 'mouse') { state.activator = true; this.helpEngage() } },
        pointerleave: (event) => { if (event.pointerType === 'mouse') { state.activator = false; state.hoverArmed = true; this.helpRelease() } },
        pointerdown: () => {
          state.pressed = true
          state.focus = false
          state.tapped = false
          // The press ends wherever it is released, inside the activator or not. A mouse press focuses before its release; a touch or pen press focuses after it, with the compatibility mouse events that end in its click, so its press lasts until that click, or a short while when no click follows.
          const release = (event) => {
            window.removeEventListener('pointerup', release, true)
            window.removeEventListener('pointercancel', release, true)
            if (event.type === 'pointercancel' || event.pointerType === 'mouse') {
              setTimeout(() => { state.pressed = false })
              return
            }
            const timer = setTimeout(clear, 500)
            function clear () { clearTimeout(timer); window.removeEventListener('click', ended, true); state.pressed = false }
            function ended () { setTimeout(clear) }
            window.addEventListener('click', ended, true)
          }
          window.addEventListener('pointerup', release, true)
          window.addEventListener('pointercancel', release, true)
        },
        // A tap is help for the innermost enabled dedicated trigger under it, and the click that follows the tap goes no further than that trigger.
        pointerup: (event) => {
          if (!dedicated || this.disabled || event.pointerType === 'mouse' || !event.isPrimary || takenTaps.has(event)) return
          takenTaps.add(event)
          state.tapped = true
          this.helpTap()
        },
        focusin: () => {
          state.focus = !state.pressed
          state.pressed = false
          this.helpEngage()
        },
        focusout: (event) => {
          state.focus = false
          if (this.helpContains(event.relatedTarget)) return
          state.focusArmed = true
          this.helpRelease()
        },
      }

      if (dedicated) {
        // Stop the host's activation before the focus delay elapses, without preventing the help button's own keyboard click.
        listeners.keydown = (event) => {
          if (event.key === 'Enter' || event.key === ' ') event.stopPropagation()
        }
      }

      return listeners
    },
    // The click of a tap that opened this help stays here; a help-only icon or button keeps every click from its host, while a mouse click on help-only text or a meter still reaches the host it is part of.
    helpClick (event) {
      const state = this.helpState
      const tapped = state.tapped

      state.tapped = false
      if (tapped || event.currentTarget.matches('button, .v-icon')) event.stopPropagation()
    },
    // A dedicated shell listens for that click on its activator element itself: a click listener among the slot's listeners would make Vuetify draw an icon as a button and a chip as a clickable chip.
    helpBindClick () {
      const state = this.helpState
      const target = this.dedicated === true ? this.helpActivator() : null

      if (target === state.clickTarget) return
      if (state.clickTarget) state.clickTarget.removeEventListener('click', this.helpClick)
      state.clickTarget = target
      if (target) target.addEventListener('click', this.helpClick)
    },
    helpContentListeners () {
      const state = this.helpState

      return {
        pointerenter: (event) => { if (event.pointerType === 'mouse') { state.content = true; this.helpEngage() } },
        pointerleave: (event) => { if (event.pointerType === 'mouse') { state.content = false; this.helpRelease() } },
        focusin: () => { state.inside = true; this.helpEngage() },
        focusout: (event) => {
          state.inside = false
          if (this.helpContains(event.relatedTarget)) return
          state.focusArmed = true
          this.helpRelease()
        },
      }
    },
    helpBindContent () {
      const state = this.helpState
      const content = this.helpContent()

      if (!content || content === state.bound) return
      this.helpUnbindContent()
      state.bound = content
      state.listeners = this.helpContentListeners()
      for (const [type, listener] of Object.entries(state.listeners)) content.addEventListener(type, listener)
    },
    helpUnbindContent () {
      const state = this.helpState

      if (!state.bound) return
      for (const [type, listener] of Object.entries(state.listeners)) state.bound.removeEventListener(type, listener)
      state.bound = null
      state.listeners = null
    },
  },
}
