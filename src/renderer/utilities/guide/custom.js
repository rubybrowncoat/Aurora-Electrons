import { admitTopics } from './registration'

export const CUSTOM_TOPICS = admitTopics('custom', [
  {
    id: 'custom.editor',
    title: 'Edit the page',
    subtitle: 'Name the custom page, place it in the navigation and choose its sections, their widths and their order.',
    cards: [
      {
        title: 'Name, category and layout',
        body: '[[ui:Name]] titles the page, [[ui:Category]] lists it in that part of the navigation after the built-in pages, and [[ui:Layout]] lays the sections out in [[ui:Rows]] in their order or packs them into balanced [[ui:Columns]].',
        detail: '[[ui:Export the page]] saves the page to a JSON file of its own, which [[ui:Import page]] in [[ui:Settings]] adds as a new custom page. [[ui:Delete the page]] removes the page from the navigation; the pages its sections come from keep every choice made on them.',
        anchor: 'custom.editor.page',
      },
      {
        title: 'Sections and widths',
        body: 'Each row sets a section\'s [[ui:Width]], moves it up or down, sets it to start folded or takes it off the page. [[ui:Add a section]] adds a section of any page that can be hosted; Empires, Settings, About, the Galaxy Map and the Tech Tree cannot.',
        detail: 'Below the large window width every section takes the whole row. A section added with its page\'s focus (a colony, a mineral, a system) keeps that focus here, whatever the page itself shows later.',
        anchor: 'custom.editor.sections',
      },
      {
        title: 'Shared view options',
        body: 'A section shows the same figures as on its own page, and shares that page\'s remembered view options: a sort, a filter or the rows per page changed here change on the page as well, and back.',
        detail: 'The view or mode a section is drawn under (such as the maintenance view of [[ui:Fuel & Maintenance]]) is held for the custom page alone and never changes the page\'s own. While the page is edited, a line above each section names its page and opens it on the focus the section keeps.',
      },
    ],
    terms: [],
  },
])
