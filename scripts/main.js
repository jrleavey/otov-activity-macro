const MODULE_ID = "otov-activity-macro";
const LEGACY_MODULE_ID = "activity-macro";
const FLAG_KEY = "activityMacros";

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | Initializing`);
});

function getActivity(appOrActivity) {
  const candidate = appOrActivity?.document ?? appOrActivity?.object ?? appOrActivity;
  if (!candidate) return null;

  const name = candidate.constructor?.name ?? "";
  const appName = appOrActivity?.constructor?.name ?? "";
  const looksLikeActivity = candidate.documentName === "Activity"
    || candidate.constructor?.metadata?.name === "Activity"
    || name.includes("Activity")
    || appName.includes("Activity");

  return looksLikeActivity ? candidate : null;
}

function getActivityItem(activity) {
  if (!activity) return null;
  return activity.item
    ?? (activity.parent?.documentName === "Item" ? activity.parent : null)
    ?? activity.actor?.items?.get?.(activity.itemId)
    ?? null;
}

function getNewAssignments(item) {
  return foundry.utils.deepClone(item?.getFlag(MODULE_ID, FLAG_KEY) ?? {});
}

function getLegacyAssignment(item, activityId) {
  const legacy = item?.getFlag(LEGACY_MODULE_ID, activityId);
  if (!legacy) return null;
  return {
    macroId: legacy.macroId ?? null,
    macroName: legacy.macroName ?? null
  };
}

function getAssignment(item, activityId) {
  return item?.getFlag(MODULE_ID, FLAG_KEY)?.[activityId]
    ?? getLegacyAssignment(item, activityId)
    ?? null;
}

async function setAssignment(item, activityId, macro) {
  const assignments = getNewAssignments(item);
  if (macro) {
    assignments[activityId] = {
      macroId: macro.id,
      macroName: macro.name
    };
  } else {
    delete assignments[activityId];
  }

  await item.setFlag(MODULE_ID, FLAG_KEY, assignments);

  // Remove an old assignment for this Activity after it has been replaced.
  if (item.getFlag(LEGACY_MODULE_ID, activityId) !== undefined) {
    await item.unsetFlag(LEGACY_MODULE_ID, activityId);
  }
}

function localize(key) {
  return game.i18n.localize(`OTOVAM.${key}`);
}

function format(key, data) {
  return game.i18n.format(`OTOVAM.${key}`, data);
}

function canConfigure(item) {
  return Boolean(game.user.isGM || item?.isOwner);
}

function resolveMacro(assignment) {
  if (!assignment) return null;
  return game.macros.get(assignment.macroId)
    ?? game.macros.find(m => m.name === assignment.macroName)
    ?? null;
}

async function openMacroAssignmentDialog(activity, app) {
  const item = getActivityItem(activity);
  if (!item) return ui.notifications.error(localize("MissingItem"));
  if (!canConfigure(item)) return ui.notifications.warn(localize("NoPermission"));

  const current = getAssignment(item, activity.id);
  const macros = [...game.macros]
    .filter(m => game.user.isGM || m.canUserExecute(game.user))
    .sort((a, b) => a.name.localeCompare(b.name));

  const escape = foundry.utils.escapeHTML;
  const options = [
    `<option value="">${escape(localize("NoMacro"))}</option>`,
    ...macros.map(m => {
      const selected = m.id === current?.macroId || (!current?.macroId && m.name === current?.macroName)
        ? " selected"
        : "";
      return `<option value="${m.id}"${selected}>${escape(m.name)}</option>`;
    })
  ].join("");

  const content = `
    <form class="otov-activity-macro-dialog">
      <div class="form-group">
        <label for="otov-am-macro-select">${escape(localize("MacroLabel"))}</label>
        <select id="otov-am-macro-select" name="macroId">${options}</select>
      </div>
      <p class="notes">${escape(localize("DialogHint"))}</p>
    </form>`;

  const saveSelection = async dialog => {
    const macroId = dialog.element.querySelector('[name="macroId"]')?.value ?? "";
    const macro = macroId ? game.macros.get(macroId) : null;
    await setAssignment(item, activity.id, macro);

    if (macro) ui.notifications.info(format("Saved", { macro: macro.name, activity: activity.name }));
    else ui.notifications.info(format("Cleared", { activity: activity.name }));

    refreshHeaderButton(app, activity);
  };

  await foundry.applications.api.DialogV2.wait({
    window: { title: format("DialogTitle", { name: activity.name }) },
    content,
    buttons: [
      {
        action: "save",
        label: localize("Save"),
        icon: "fas fa-floppy-disk",
        default: true,
        callback: (_event, _button, dialog) => saveSelection(dialog)
      },
      {
        action: "clear",
        label: localize("Clear"),
        icon: "fas fa-trash",
        callback: async (_event, _button, dialog) => {
          const select = dialog.element.querySelector('[name="macroId"]');
          if (select) select.value = "";
          return saveSelection(dialog);
        }
      },
      {
        action: "cancel",
        label: localize("Cancel"),
        icon: "fas fa-xmark"
      }
    ],
    rejectClose: false
  });
}

function getRootElement(app, element) {
  if (element instanceof HTMLElement) return element;
  if (element?.[0] instanceof HTMLElement) return element[0];
  if (app?.element instanceof HTMLElement) return app.element;
  if (app?.element?.[0] instanceof HTMLElement) return app.element[0];
  return null;
}

function refreshHeaderButton(app, activity) {
  const root = getRootElement(app);
  const button = root?.querySelector(".otov-activity-macro-control");
  if (!button) return;

  const assigned = Boolean(resolveMacro(getAssignment(getActivityItem(activity), activity.id)));
  button.classList.toggle("has-macro", assigned);
  button.dataset.tooltip = assigned ? localize("ButtonAssigned") : localize("ButtonTitle");
}

function addActivityHeaderButton(app, element) {
  const activity = getActivity(app);
  if (!activity) return;

  const item = getActivityItem(activity);
  if (!item) return;

  const root = getRootElement(app, element);
  const header = root?.querySelector("header.window-header, .window-header");
  if (!header || header.querySelector(".otov-activity-macro-control")) return;

  const controls = header.querySelector(".window-controls") ?? header;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "header-control icon otov-activity-macro-control";
  button.dataset.action = "otovActivityMacro";
  button.dataset.tooltip = localize("ButtonTitle");
  button.setAttribute("aria-label", localize("ButtonTitle"));
  button.innerHTML = '<i class="fas fa-puzzle-piece" aria-hidden="true"></i>';
  button.disabled = !canConfigure(item);

  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    openMacroAssignmentDialog(activity, app);
  });

  const menuButton = controls.querySelector(
    '[data-action="toggleControls"], [data-action="controls"], [data-action="menu"], button:has(.fa-ellipsis-vertical), a:has(.fa-ellipsis-vertical)'
  );

  if (menuButton) controls.insertBefore(button, menuButton);
  else controls.prepend(button);

  refreshHeaderButton(app, activity);
}

Hooks.on("renderApplicationV2", (app, element) => {
  try {
    addActivityHeaderButton(app, element);
  } catch (error) {
    console.error(`${MODULE_ID} | Failed to add Activity macro control`, error);
  }
});

Hooks.on("dnd5e.postUseActivity", async (activity, config = {}, results = {}) => {
  const item = getActivityItem(activity);
  if (!item) return;

  const assignment = getAssignment(item, activity.id);
  if (!assignment) return;

  const macro = resolveMacro(assignment);
  if (!macro) {
    ui.notifications.warn(format("MissingMacro", { activity: activity.name }));
    return;
  }

  if (!game.user.isGM && !macro.canUserExecute(game.user)) {
    ui.notifications.warn(format("NoMacroPermission", { macro: macro.name }));
    return;
  }

  const actor = activity.actor ?? item.actor ?? null;
  const token = actor?.getActiveTokens?.(true, true)?.[0] ?? null;
  const targets = [...game.user.targets];
  const speaker = ChatMessage.getSpeaker({ actor, token });

  try {
    await macro.execute({
      activity,
      item,
      actor,
      token,
      targets,
      speaker,
      config,
      results,
      concentration: config?.concentration ?? null
    });
  } catch (error) {
    console.error(`${MODULE_ID} | Macro execution failed`, { error, activity, item, macro });
    ui.notifications.error(format("ExecutionError", { activity: activity.name }));
  }
});
