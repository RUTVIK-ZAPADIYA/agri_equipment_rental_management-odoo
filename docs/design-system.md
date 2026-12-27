# Workspace design system

How the signed-in ERP is built. The public website and login are described in [website.md](website.md).

## Tokens and themes

`client/src/styles/tokens.css` holds every colour, size and shadow. Components use the variables, never raw colours. Dark mode is a second set of values under `[data-theme='dark']`; it applies only while the workspace is open.

`base.css` loads in Tailwind's base layer, so utilities and component styles override it. Keep other files unlayered.

Chart colours are `--chart-1` to `--chart-5`. They were checked for colour-blind separation in both themes. Every chart has its numbers as a table, beside it or in the report it links to.

## Building a module

| Need                     | Use                                                                  |
| ------------------------ | -------------------------------------------------------------------- |
| List of records          | `components/table/DataTable.jsx`, columns from `col()`               |
| Create or edit form      | `components/form/FormSheet.jsx`                                      |
| Short action on a record | `components/ActionForm.jsx` with a `command()`                       |
| Record details           | `components/ui/sheet.jsx`, or `pages/DetailPage.jsx` for a full page |
| Confirmation             | `components/ConfirmDialog.jsx`                                       |
| Chart                    | `components/ChartPanel.jsx` with `TimeBars` or `RankBars`            |

Master data is configured in `modules/config.js`, operational lists in `modules/views.js` and their actions in `modules/operations.js`. Reports are in `modules/reports.js`. Sidebar entries are in `navigation/nav.js`; several views of one module share its route through a query such as `/billing?tab=payments`. Related pages, such as farmers and villages, share one entry through its `tabs`.

## Keeping it simple

Everything has one place. Before adding something, check that it is not on screen already.

- A page has a heading, its main button and its content. No introduction under the heading.
- A list is not repeated as a tab when a filter shows the same rows.
- Opening a record offers every action on it. A table row has at most the usual next step.
- Waiting work is listed under **Needs attention** on the dashboard only. The bell shows messages.
- A dashboard shows at most four figures, and none that the panels below repeat.
- Columns that are rarely needed are `optional`. People switch them on under **Table options**, where the CSV export is too.

## Schedule board

`pages/operations/DispatchBoard.jsx` draws the board and `schedule.js` holds its rules. The week gives every booking a card in its day, whatever its length, so the time and farmer can always be read. Only the day view is drawn to scale. Rows without work are listed once below the board. Colour is never the only sign: late work, conflicts and finished work also have an icon or words.

## Table data

Plain browsing is paged by the server. The list API has no sort parameter and few filters, so sorting or any other filter reads up to 2,000 records and works on them in the browser. The table says when that limit is reached. Exports read up to 5,000.

## Permissions

The interface hides what a role cannot use, but the API decides. The permission editor reads `server/src/config/permissions.js` directly, so that file must stay free of server-only imports.

## Saved in the browser

Theme, sidebar and visible table columns are stored in `localStorage` under `agridesk-preferences`. They do not follow a user to another device.
