# Workspace design system

How the signed-in ERP is built. The public website and login are described in [website.md](website.md).

## Tokens and themes

`client/src/styles/tokens.css` holds every colour, size and shadow. Components use the variables, never raw colours. Dark mode is a second set of values under `[data-theme='dark']`; compact tables use `[data-density='compact']`. Both apply only while the workspace is open.

`base.css` loads in Tailwind's base layer, so utilities and component styles override it. Keep other files unlayered.

Chart colours are `--chart-1` to `--chart-5`. They were checked for colour-blind separation in both themes. Every chart also has a table view.

## Building a module

| Need                     | Use                                                                  |
| ------------------------ | -------------------------------------------------------------------- |
| List of records          | `components/table/DataTable.jsx`, columns from `col()`               |
| Create or edit form      | `components/form/FormSheet.jsx`                                      |
| Short action on a record | `components/ActionForm.jsx` with a `command()`                       |
| Record details           | `components/ui/sheet.jsx`, or `pages/DetailPage.jsx` for a full page |
| Confirmation             | `components/ConfirmDialog.jsx`                                       |
| Chart                    | `components/ChartPanel.jsx` with `TimeBars` or `RankBars`            |

Master data is configured in `modules/config.js`, operational lists in `modules/views.js` and their actions in `modules/operations.js`. Reports are in `modules/reports.js`. Sidebar entries are in `navigation/nav.js`; several views of one module share its route through a query such as `/billing?tab=payments`.

## Table data

Plain browsing is paged by the server. The list API has no sort parameter and few filters, so sorting or any other filter reads up to 2,000 records and works on them in the browser. The table says when that limit is reached. Exports read up to 5,000.

## Permissions

The interface hides what a role cannot use, but the API decides. The Roles page reads `server/src/config/permissions.js` directly, so that file must stay free of server-only imports.

## Saved in the browser

Theme, density, sidebar, table layouts, saved filters, dashboard layout, muted alerts, financial-year start and the invoice letterhead are stored in `localStorage` under `agridesk-preferences`. They do not follow a user to another device.
