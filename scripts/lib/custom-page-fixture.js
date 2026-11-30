// The fixture custom pages (src/renderer/pages/custom.vue): one in each layout, each drawing sections of three pages, one of them under a pinned view and one shared by two sections, a section that folds itself, and a section whose key no longer exists; and one under a custom category with an icon of its own, holding a 2/3 section beside a 1/3 container that stacks two sections, and a full container that sets two halves side by side. web:smoke plants them before it visits `CUSTOM_ROUTES`; scripts/check-custom-pages.js starts from them.
const CUSTOM_PAGES = Object.freeze({
  version: 2,
  categories: [{ id: 'category-fleet', name: 'Fleet desk', icon: 'mdi-rocket-launch-outline' }],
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
    {
      id: 'smoke-boxes',
      name: 'Fixture containers',
      category: 'category-fleet',
      icon: 'mdi-fuel',
      layout: 'flex',
      entries: [
        { key: 'commanders.roster', width: '2/3', startsFolded: false, title: 'Roster' },
        {
          kind: 'container',
          id: 'box-side',
          width: '1/3',
          layout: 'column',
          entries: [
            { key: 'logistics.fuel-balance', width: 'full', startsFolded: false, title: 'Fuel balance per year' },
            { key: 'lagrange.stabilisation-ships', width: 'full', startsFolded: false, title: 'Stabilisation ships' },
          ],
        },
        {
          kind: 'container',
          id: 'box-row',
          width: 'full',
          layout: 'row',
          entries: [
            { key: 'finances.treasury', width: '1/2', startsFolded: false, title: 'Treasury' },
            { key: 'finances.sources', width: '1/2', startsFolded: false, title: 'Income and spending by source' },
          ],
        },
      ],
    },
  ],
})

const CUSTOM_ROUTES = Object.freeze(CUSTOM_PAGES.pages.map((page) => `/custom?page=${page.id}`))

module.exports = { CUSTOM_PAGES, CUSTOM_ROUTES }
