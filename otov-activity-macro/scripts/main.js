const MODULE_ID = "otov-activity-macro";
const FLAG_KEY = "activityMacros";

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | Initializing`);
});

/**
 * Return the parent Item for an Activity document.
 * D&D 5e has changed some Activity internals between releases, so this is
 * intentionally defensive.
 */
function getActivityItem(activity) {
  return activity?.item
    ?? (activity?.parent?.documentName === "Item" ? activity.parent : null)
    ?? null;
}

function isActivityDocument(document, app) {
  if (!document) return false;
  const constructorName = document.constructor?.name ?? "";
  const appName = app?.constructor?.name ?? "";
  return document.documentName === "Activity"
    || document.constructor?.metadata?.name === "Activity"
    || constructorName.includes("Activity")
    || (appName.includes("Activity") && Boolean(getActivityItem(document)));
}

function getAssignment(item, activityId) {
  return item?.getFlag(MODULE_ID, FLAG_KEY)?.[activityId] ?? null;
}

async function setAssignment(item, activity, macro) {
  const assignments = foundry.utils.deepClone(item.getFlag(MODULE_ID, FLAG_KEY) ?? {});
  if (macro) {
    assignments[activity.id] = {
      macroId: macro.id,
      macroName: macro.name
    };
  } else {
    delete assignments[activity.id];
  }
  await item.setFlag(MODULE_ID, FLAG_KEY, assignments);
}

function localize(key) {
  return game.i18n.localize(`OTOVAM.${key}`);
}

function format(key, data) {
  return game.i18n.format(`OTOVAM.${key}`, data);
}

async function openMacroAssignmentDialog(activity, app) {
  const item = getActivityItem(activity);
  if (!item) return ui.notifications.error(localize("MissingItem"));
  if (!item.isOwner) return ui.notifications.warn(localize("NoPermission"));

  const current = getAssignment(item, activity.id);
  const macros = [...game.macros]
    .filter(macro => macro.canUserExecute(game.user) || game.user.isGM)
    .sort((a, b) => a.name.localeCompare(b.name));

  const options = [
    `<option value="">${foundry.utils.escapeHTML(localize("NoMacro"))}</option>`,
    ...macros.map(macro => {
      const selected = macro.id === current?.macroId ? " selected" : "";
      return `<option value="${macro.id}"${selected}>${foundry.utils.escapeHTML(macro.name)}</option>`;
    })
  ].join("");

  const content = `
    <form class="otov-activity-macro-dialog">
      <div class="form-group">
        <label for="otov-am-macro-select">${foundry.utils.escapeHTML(localize("MacroLabel"))}</label>
        <select id="otov-am-macro-select" name="macroId">${options}</select>
      </div>
    </form>`;

  const save = async (_event, button, dialog) => {
    const macroId = dialog.element.querySelector('[name="macroId"]')?.value ?? "";
    const macro = macroId ? game.macros.get(macroId) : null;
    await setAssignment(item, activity, macro);
    if (macro) {
      ui.notifications.info(format("Saved", { macro: macro.name, activity: activity.name }));
    } else {
      ui.notifications.info(format("Cleared", { activity: activity.name }));
    }
    updateHeaderButton(app, activity);
  };

  if (foundry.applications?.api?.DialogV2) {
    await foundry.applications.api.DialogV2.wait({
      window: { title: format("DialogTitle", { name: activity.name }) },
      content,
      buttons: [
        { action: "save", label: localize("Save"), icon: "fas fa-floppy-disk", default: true, callback: save },
        { action: "clear", label: localize("Clear"), icon: "fas fa-trash", callback: async (_e, _b, dialog) => {
          const select = dialog.element.querySelector('[name="macroId"]');
          if (select) select.value = "";
          return save(_e, _b, dialog);
        }},
        { action: "cancel", label: localize("Cancel"), icon: "fas fa-xmark" }
      ],
      rejectClose: false
    });
    return;
  }

  // Legacy fallback, primarily for easier testing on older Foundry builds.
  new Dialog({
    title: format("DialogTitle", { name: activity.name }),
    content,
    buttons: {
      save: {
        icon: '<i class="fas fa-floppy-disk"></i>',
        label: localize("Save"),
        callback: async html => {
          const macroId = html.find('[name="macroId"]').val() ?? "";
          const macro = macroId ? game.macros.get(macroId) : null;
          await setAssignment(item, activity, macro);
          updateHeaderButton(app, activity);
        }
      },
      clear: {
        icon: '<i class="fas fa-trash"></i>',
        label: localize("Clear"),
        callback: async () => {
          await setAssignment(item, activity, null);
          updateHeaderButton(app, activity);
        }
      }
    },
    default: "save"
  }).render(true);
}

function findWindowHeader(element) {
  return element?.querySelector?.("header.window-header")
    ?? element?.querySelector?.(".window-header")
    ?? null;
}

function updateHeaderButton(app, activity) {
  const root = app?.element instanceof HTMLElement ? app.element : app?.element?.[0];
  const button = root?.querySelector?.(".otov-activity-macro-control");
  if (!button) return;
  const item = getActivityItem(activity);
  button.classList.toggle("has-macro", Boolean(getAssignment(item, activity.id)?.macroId));
}

function addActivityHeaderButton(app, element) {
  const activity = app?.document ?? app?.object;
  if (!isActivityDocument(activity, app)) return;

  const header = findWindowHeader(element);
  if (!header || header.querySelector(".otov-activity-macro-control")) return;

  const item = getActivityItem(activity);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "header-control otov-activity-macro-control";
  button.dataset.tooltip = localize("ButtonTitle");
  button.setAttribute("aria-label", localize("ButtonTitle"));
  button.innerHTML = '<i class="fas fa-puzzle-piece" aria-hidden="true"></i>';
  button.classList.toggle("has-macro", Boolean(getAssignment(item, activity.id)?.macroId));
  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    openMacroAssignmentDialog(activity, app);
  });

  const controls = header.querySelector(".window-controls")
    ?? header.querySelector(".header-control")?.parentElement
    ?? header;
  const menu = controls.querySelector('[data-action="toggleControls"], [data-action="menu"], .fa-ellipsis-vertical')?.closest("button, a");
  if (menu) controls.insertBefore(button, menu);
  else controls.prepend(button);
}

Hooks.on("renderApplicationV2", (app, element) => {
  try {
    addActivityHeaderButton(app, element);
  } catch (error) {
    console.error(`${MODULE_ID} | Failed to add Activity header control`, error);
  }
});

Hooks.on("dnd5e.postUseActivity", async (activity, config = {}, results = {}) => {
  const item = getActivityItem(activity);
  if (!item) return;

  const assignment = getAssignment(item, activity.id);
  if (!assignment?.macroId) return;

  const macro = game.macros.get(assignment.macroId);
  if (!macro || (!macro.canUserExecute(game.user) && !game.user.isGM)) {
    return ui.notifications.warn(format("MissingMacro", { activity: activity.name }));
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
    console.error(`${MODULE_ID} | Macro execution failed`, {
      error,
      activity,
      item,
      assignment
    });
    ui.notifications.error(format("ExecutionError", { activity: activity.name }));
  }
});
