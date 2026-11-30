import { admitTopics } from './registration'

export const CUSTOM_TOPICS = admitTopics('custom', [
  {
    id: 'custom.editor',
    title: 'Edit the page',
    subtitle: 'Name the custom page, place it in the navigation with an icon, and choose its sections and containers, their widths and their order.',
    cards: [
      {
        title: 'Name, category, icon and layout',
        body: '[[ui:Name]] titles the page, [[ui:Category]] lists it in that part of the navigation after the built-in pages, [[ui:Icon]] draws it in the sidebar, the tabs and [[ui:Go to page]], and [[ui:Layout]] lays the sections out in [[ui:Rows]] in their order or packs them into balanced [[ui:Columns]].',
        detail: '[[ui:Category]] takes a category of the app\'s own or a custom category made under [[ui:Sections]] in [[ui:Settings]]. [[ui:Icon]] searches every icon of the app\'s icon font by name, its words as in "truck fast"; cleared, the page takes the default custom page icon. [[ui:Export the page]] saves the page to a JSON file of its own, which [[ui:Import page]] in [[ui:Settings]] adds as a new custom page. [[ui:Delete the page]] removes the page from the navigation; the pages its sections come from keep every choice made on them.',
        anchor: 'custom.editor.page',
      },
      {
        title: 'Sections and widths',
        body: 'Each row sets a section\'s [[ui:Width]], moves it up or down, sets it to start folded or takes it off the page. [[ui:Add a section]] adds a section of any page that can be hosted; Empires, Settings, About, the Galaxy Map and the Tech Tree cannot.',
        detail: 'Below the large window width every section takes the whole row. A section added with its page\'s focus (a colony, a mineral, a system) keeps that focus here, whatever the page itself shows later.',
        anchor: 'custom.editor.sections',
      },
      {
        title: 'Containers',
        body: '[[ui:Add a container]] adds a container that takes its own [[ui:Width]] of the page and holds several sections: [[ui:Stacked]] draws them one above the other, [[ui:Side by side]] in a row, each at its [[ui:Width in the container]].',
        detail: 'The tray arrow down of a section moves it into a container, last; inside, the arrows move it within the container and the tray arrow up moves it out, right after the container. Removing a container asks whether its sections stay on the page in its place or go with it. A container holds sections, never another container; below the large window width it stacks its sections as well.',
        anchor: 'custom.editor.sections',
      },
      {
        title: 'Tile strips',
        body: '[[ui:Add a tile strip]] adds a row of single figures picked from any pages that can be hosted, at its own [[ui:Width]], on the page or in a container. [[ui:Edit the tiles]] lists its tiles, to move or take off, with a picker below the list that adds one more.',
        detail: 'Each tile is the tile its page opens with: the same figure, note and mark, drawn under the view its page shows it in, and its label opens that page. A tile its page no longer has keeps the title it was picked under, marked as removed.',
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
