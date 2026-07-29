# OTOV Activity Macro

A private Foundry VTT module for D&D 5e that restores per-Activity macro assignment.

## What it does

- Adds a puzzle-piece button to the header of each D&D 5e Activity configuration window.
- Lets you assign one existing World Macro to that specific Activity.
- Executes the assigned Macro after the Activity is used.
- Stores assignments on the parent Item, so they travel with the Item when it is copied into actors and compendiums.

## Macro arguments

The assigned Macro receives one object containing:

```js
{
  activity,
  item,
  actor,
  token,
  targets,
  speaker,
  config,
  results,
  concentration
}
```

Example Macro:

```js
const { activity, item, actor, token, targets, results } = scope;
console.log({ activity, item, actor, token, targets, results });
```

Depending on how Foundry exposes Macro arguments in the installed build, the named properties may also be directly available. Existing Activity Macro scripts should be tested before deleting the old module.

## GitHub setup

Before publishing, replace every occurrence of `jrleavey` in `module.json` with your GitHub username.

Create a GitHub Release and attach these two assets:

- `module.json`
- `otov-activity-macro.zip`

Foundry manifest URL:

```text
https://github.com/jrleavey/otov-activity-macro/releases/latest/download/module.json
```

## License

MIT. This project is derived conceptually from the MIT-licensed Activity Macro module by reshikino.
