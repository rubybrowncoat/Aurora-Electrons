// The fixture custom pages (src/renderer/pages/custom.vue): one in each layout, each drawing sections of three pages, one of them under a pinned view and one shared by two sections, a section that folds itself, and a section whose key no longer exists. web:smoke plants them before it visits `CUSTOM_ROUTES`; scripts/check-custom-pages.js starts from them.
const CUSTOM_PAGES = Object.freeze({
  version: 1,
  pages: [
    {
      id: 'smoke-rows',
      name: 'Fixture rows',
      category: 'economy',
      layout: 'flex',
      entries: [
        { key: 'finances.sources', width: '1/2', startsFolded: false, title: 'Income and spending by source' },
        { key: 'finances.treasury', width: '1/2', startsFolded: false, title: 'Treasury' },
        { key: 'logistics.maintenance-locations', width: '2/3', startsFolded: false, title: 'Maintenance locations' },
        { key: 'colony-outlook.colonies', width: '1/3', startsFolded: false, title: 'Colonies' },
        { key: 'finances.retired-panel', width: 'full', startsFolded: false, title: 'A section since removed' },
      ],
    },
    {
      id: 'smoke-columns',
      name: 'Fixture columns',
      category: 'command',
      layout: 'masonry',
      entries: [
        { key: 'production.completions', width: '1/2', startsFolded: false, title: 'Completions' },
        { key: 'finances.cycles', width: '1/2', startsFolded: false, title: 'Income and spending per cycle' },
        { key: 'minerals.by-mineral', width: '1/2', startsFolded: false, title: 'By mineral' },
        { key: 'finances.payouts', width: '1/2', startsFolded: true, title: 'Civilian shipping-line payouts' },
        { key: 'log.checklist', width: '1/2', startsFolded: true, title: 'Short-interval checklist' },
      ],
    },
  ],
})

const CUSTOM_ROUTES = Object.freeze(CUSTOM_PAGES.pages.map((page) => `/custom?page=${page.id}`))

module.exports = { CUSTOM_PAGES, CUSTOM_ROUTES }
