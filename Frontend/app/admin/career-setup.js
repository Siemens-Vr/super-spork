import {
  setupDialog,
  setupKeys,
  setupPermission,
  newSetup,
  mergeSetup,
  newSkill,
  newScenario,
  readSetupStep,
  readSkillEditor,
  skillWeightStatus,
} from "./career-setup-views.js";
export function createCareerSetup({
  client,
  can,
  session,
  openDialog,
  closeDialog,
  refresh,
  authError,
}) {
  let resuming = false,
    skillPanel = null;
  let draft = null,
    refs = null,
    trigger = null,
    review = null,
    error = "",
    uncertain = false,
    busy = false,
    opened = false,
    generation = 0,
    savedData = "";
  const form = () => document.querySelector("[data-career-setup-form]");
  const current = (version, owner) =>
    generation === version &&
    session().auth === "ready" &&
    session().user?.id === owner;
  function capture() {
    if (busy || uncertain) return;
    if (skillPanel && form()) {
      const data = new FormData(form());
      if (skillPanel.mode === "select") {
        skillPanel.selectedIds = data.getAll("selectedCompetencies");
        skillPanel.query = String(data.get("skillSearch") || "");
      } else skillPanel.row = readSkillEditor(data, skillPanel.row);
      return;
    }
    if (draft && draft.step < 5 && can(setupPermission(draft.step)) && form())
      draft.data[setupKeys[draft.step]] = readSetupStep(
        draft.step,
        new FormData(form()),
        draft.data[setupKeys[draft.step]],
      );
  }
  function controls() {
    const dialog = document.querySelector("[data-career-setup]");
    if (!dialog) return;
    dialog.setAttribute("aria-busy", String(busy));
    const confirmation = dialog.querySelector('input[name="confirmed"]');
    if (confirmation) confirmation.disabled = busy || uncertain;
    for (const fieldset of dialog.querySelectorAll("form>fieldset"))
      fieldset.disabled =
        busy ||
        uncertain ||
        (draft.step < 5 && !can(setupPermission(draft.step)));
    for (const control of dialog.querySelectorAll("button")) {
      control.disabled =
        (draft.publishedAt && control.dataset.setupAction === "step") ||
        busy ||
        (uncertain &&
          !["reload", "discard-close"].includes(control.dataset.setupAction)) ||
        (control.hasAttribute("data-setup-submit") &&
          draft.step === 5 &&
          !review?.ready);
      if (skillPanel && ["step", "back"].includes(control.dataset.setupAction))
        control.disabled = true;
      if (
        ["create-skill", "select-skills"].includes(
          control.dataset.setupAction,
        ) &&
        draft.data.skills.rows.length >= 100
      )
        control.disabled = true;
      if (control.dataset.setupAction === "back" && draft.step === 0)
        control.disabled = true;
      if (
        ["remove-row", "move-up", "move-down"].includes(
          control.dataset.setupAction,
        )
      ) {
        const rows = draft.data[setupKeys[draft.step]]?.rows || [],
          i = rows.findIndex((r) => r.key === control.dataset.key);
        if (
          (control.dataset.setupAction === "remove-row" &&
            draft.step === 3 &&
            rows.length === 1) ||
          (control.dataset.setupAction === "move-up" && i === 0) ||
          (control.dataset.setupAction === "move-down" && i === rows.length - 1)
        )
          control.disabled = true;
      }
    }
  }
  function positionProgress() {
    if (!opened) return;
    document
      .querySelector('[data-career-setup] [aria-current="step"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function render() {
    if (!opened || !draft) return;
    openDialog(
      setupDialog(draft, refs, can, {
        error,
        review,
        uncertain,
        skillPanel,
        dirty: JSON.stringify(draft.data) !== savedData || !!skillPanel,
      }),
      trigger,
    );
    controls();
    document
      .getElementById(error ? "setup-error" : "setup-step-title")
      ?.focus();
    positionProgress();
    filterSkills();
  }
  function filterSkills() {
    if (skillPanel?.mode !== "select") return;
    const search = document.querySelector("[data-setup-skill-search]");
    if (!search) return;
    const query = search.value.trim().toLowerCase();
    let visible = 0;
    for (const option of document.querySelectorAll("[data-skill-option]")) {
      option.hidden = !option.dataset.search.includes(query);
      if (!option.hidden) visible++;
    }
    const empty = document.querySelector("[data-skill-no-results]");
    if (empty) empty.hidden = visible > 0;
    const count = document.querySelector("[data-skill-selection-count]");
    if (count) count.textContent = `${skillPanel.selectedIds.length} selected`;
  }
  function commitSkillPanel(validate = true) {
    if (!skillPanel) return true;
    const rows = draft.data.skills.rows;
    if (skillPanel.mode === "select") {
      const selected = new Set(skillPanel.selectedIds);
      const additions = refs.competencies.filter(
        (c) =>
          selected.has(c.id) && !rows.some((row) => row.competencyId === c.id),
      );
      if (validate && !additions.length)
        error = "Select at least one competency to add.";
      else if (rows.length + additions.length > 100)
        error =
          "A career can include at most 100 competencies. Select fewer competencies.";
      else
        for (const c of additions)
          rows.push({
            ...newSkill(),
            competencyId: c.id,
            weight: rows.length ? "1" : "100",
          });
    } else {
      const row = skillPanel.row;
      if (
        validate &&
        !row.competencyId &&
        (!/^[A-Z0-9_-]{1,60}$/.test(row.code) ||
          row.name.length < 3 ||
          row.description.length < 5)
      )
        error =
          "Enter a code using uppercase letters, numbers, underscores or hyphens, a name of at least 3 characters, and a definition of at least 5 characters.";
      else if (
        validate &&
        !row.competencyId &&
        (rows.some(
          (r) =>
            r.key !== row.key &&
            r.code.toUpperCase() === row.code.toUpperCase(),
        ) ||
          refs.competencies.some(
            (c) => c.code.toUpperCase() === row.code.toUpperCase(),
          ))
      )
        error =
          "This competency code already exists. Select the existing competency or enter a different code.";
      else if (
        validate &&
        [row.weight, row.requiredScore].some(
          (value) =>
            !Number.isInteger(Number(value)) ||
            Number(value) < 1 ||
            Number(value) > 100,
        )
      )
        error =
          "Weight and required score must be whole numbers from 1 to 100.";
      else {
        const index = rows.findIndex((r) => r.key === row.key);
        if (index >= 0) rows[index] = row;
        else if (rows.length < 100) rows.push(row);
        else error = "A career can include at most 100 competencies.";
      }
    }
    if (error) return false;
    skillPanel = null;
    review = null;
    return true;
  }
  async function operate(task) {
    if (busy || !draft || !opened) return;
    capture();
    const version = generation,
      owner = session().user?.id;
    const assert = () => {
      if (!current(version, owner)) throw new Error("SETUP_CANCELLED");
    };
    busy = true;
    error = "";
    controls();
    try {
      await task(assert);
    } catch (failure) {
      if (!current(version, owner)) return;
      if (failure.status === 401 || failure.code === "MFA_REQUIRED") {
        controller.reset();
        authError(failure);
        return;
      }
      error = failure.message || "Unable to save this draft. Try again.";
      uncertain =
        uncertain ||
        failure.code === "NETWORK_ERROR" ||
        failure.status === 0 ||
        failure.status >= 500 ||
        failure.status === 409 ||
        (resuming && !draft.version);
      if (failure.code === "SETUP_INCOMPLETE")
        review = { ready: false, issues: failure.details || [] };
    } finally {
      if (current(version, owner)) {
        busy = false;
        render();
      }
    }
  }
  async function save(assert, nextStep = draft.step) {
    if (uncertain)
      throw new Error("Reload the saved draft before making another change.");
    if (draft.step < 5 && can(setupPermission(draft.step))) {
      const key = setupKeys[draft.step];
      const saved = await client.saveCareerSetup(draft.id, {
        version: draft.version,
        section: key,
        value: draft.data[key],
        step: nextStep,
      });
      assert();
      draft.version = saved.version;
      savedData = JSON.stringify({ ...draft.data, ...saved.data });
      // Preserve local defaults for steps that have not yet been saved.
      draft.data = { ...draft.data, ...saved.data };
    }
  }
  async function check(assert) {
    if (!draft.version) return;
    const checked = await client.reviewCareerSetup(draft.id);
    assert();
    if (checked.version !== draft.version) {
      const failure = new Error(
        "This draft changed. Reload it before continuing.",
      );
      failure.status = 409;
      throw failure;
    }
    review = checked;
  }
  async function go(step, validate = false) {
    if (uncertain) return;
    await operate(async (assert) => {
      const oldStep = draft.step;
      await save(assert, step);
      if (validate && can(setupPermission(oldStep))) {
        await check(assert);
        const issues = review?.issues.filter((i) => i.step === oldStep) || [];
        if (issues.length) {
          error = issues.map((i) => i.message).join(" ");
          return;
        }
      }
      draft.step = step;
      if (step === 1 && !draft.data.skills.title)
        draft.data.skills.title = `${draft.data.career.title} core skills`;
      if (step === 2 && !draft.data.assessment.title)
        draft.data.assessment.title = `${draft.data.career.title} assessment`;
      if (step === 5) await check(assert);
    });
  }
  function dismiss() {
    controller.reset();
    closeDialog();
    void refresh();
  }
  const controller = {
    isOpen: () => opened,
    reset() {
      generation++;
      draft = null;
      refs = null;
      review = null;
      error = "";
      uncertain = false;
      busy = false;
      opened = false;
      savedData = "";
      resuming = false;
      skillPanel = null;
    },
    async start(references, sourceId, sourceTrigger) {
      controller.reset();
      refs = references;
      trigger = sourceTrigger;
      draft = newSetup();
      resuming = !!sourceId;
      if (sourceId) draft.id = sourceId;
      savedData = JSON.stringify(draft.data);
      opened = true;
      render();
      if (sourceId)
        await operate(async (assert) => {
          const loaded = await client.careerSetup(sourceId);
          assert();
          draft = mergeSetup(loaded);
          savedData = JSON.stringify(draft.data);
          if (draft.step === 5 && !draft.publishedAt) await check(assert);
        });
    },
    async saveClose() {
      if (busy || !opened || uncertain) return;
      capture();
      error = "";
      if (!commitSkillPanel(false)) {
        render();
        return;
      }
      // The editor form is still mounted; render the table before normal capture.
      render();
      await operate(async (assert) => {
        if (draft.version || JSON.stringify(draft.data) !== savedData)
          await save(assert);
        dismiss();
      });
    },
    async reload() {
      await operate(async (assert) => {
        try {
          const saved = await client.careerSetup(draft.id);
          assert();
          draft = mergeSetup(saved);
          skillPanel = null;
          savedData = JSON.stringify(draft.data);
        } catch (failure) {
          assert();
          if (failure.status !== 404 || draft.version || resuming)
            throw failure;
        }
        uncertain = false;
        if (draft.step === 5 && !draft.publishedAt) await check(assert);
      });
    },
  };
  document.addEventListener("submit", (event) => {
    if (!event.target.matches("[data-career-setup-form]")) return;
    event.preventDefault();
    if (!opened || busy || uncertain) return;
    if (skillPanel) {
      capture();
      error = "";
      commitSkillPanel();
      render();
      return;
    }
    if (draft.step < 5) {
      void go(draft.step + 1, true);
      return;
    }
    const confirmed = new FormData(event.target).get("confirmed") === "on";
    if (!confirmed) {
      error = "Confirm that you reviewed and approve the complete setup.";
      render();
      return;
    }
    if (!can("careers.manage") || !can("assessments.manage") || !review?.ready)
      return;
    void operate(async (assert) => {
      const result = await client.publishCareerSetup(draft.id, {
        version: draft.version,
        confirmed: true,
      });
      assert();
      draft.publishedAt = new Date().toISOString();
      draft.publishedCareerId = result.careerId;
      draft.publishedBlueprintId = result.blueprintId;
    });
  });
  document.addEventListener("click", (event) => {
    const control = event.target.closest("[data-setup-action]");
    if (!control || !opened || control.disabled || busy) return;
    const action = control.dataset.setupAction;
    if (action === "save-close") {
      void controller.saveClose();
      return;
    }
    if (action === "discard-close" || action === "done") {
      dismiss();
      return;
    }
    if (action === "reload") {
      void controller.reload();
      return;
    }
    if (uncertain || draft.publishedAt) return;
    if (skillPanel) {
      if (action === "cancel-skill") {
        skillPanel = null;
        error = "";
        render();
      }
      return;
    }
    if (action === "step") {
      void go(Number(control.dataset.step));
      return;
    }
    if (action === "back") {
      void go(Math.max(0, draft.step - 1));
      return;
    }
    if (![1, 3].includes(draft.step) || !can(setupPermission(draft.step)))
      return;
    capture();
    const rows = draft.data[setupKeys[draft.step]].rows,
      index = rows.findIndex((r) => r.key === control.dataset.key);
    error = "";
    if (
      draft.step === 1 &&
      ["create-skill", "select-skills", "edit-skill"].includes(action)
    ) {
      if (action === "edit-skill" && index >= 0)
        skillPanel = { mode: "edit", row: { ...rows[index] } };
      if (rows.length < 100 && action === "create-skill")
        skillPanel = {
          mode: "create",
          row: { ...newSkill(), weight: rows.length ? "1" : "100" },
        };
      if (rows.length < 100 && action === "select-skills")
        skillPanel = { mode: "select", selectedIds: [], query: "" };
    }
    if (action === "add-row" && draft.step === 3 && rows.length < 20)
      rows.push(newScenario());
    if (
      action === "remove-row" &&
      (draft.step === 1 || rows.length > 1) &&
      index >= 0
    ) {
      rows.splice(index, 1);
    }
    if (action === "move-up" && index > 0)
      [rows[index - 1], rows[index]] = [rows[index], rows[index - 1]];
    if (action === "move-down" && index >= 0 && index < rows.length - 1)
      [rows[index], rows[index + 1]] = [rows[index + 1], rows[index]];
    review = null;
    render();
  });
  document.addEventListener("change", (event) => {
    if (
      !event.target.closest("[data-career-setup-form]") ||
      !opened ||
      busy ||
      uncertain ||
      draft.step >= 5
    )
      return;
    capture();
    review = null;
    if (skillPanel) {
      filterSkills();
      return;
    }
    if (
      event.target.name === "mode" ||
      /\.(competencyId|scenarioId)$/.test(event.target.name)
    )
      render();
  });
  document.addEventListener("input", (event) => {
    if (
      !event.target.closest("[data-career-setup-form]") ||
      !opened ||
      busy ||
      uncertain ||
      draft.step >= 5
    )
      return;
    capture();
    review = null;
    if (skillPanel) filterSkills();
    const status = document.querySelector(
      "[data-career-setup] .setup-save-status",
    );
    if (status)
      status.textContent =
        "Unsaved changes · Continue, Back or Save draft to keep your progress.";
    const total = document.querySelector("[data-setup-weight]");
    if (total) {
      const status = skillWeightStatus(draft.data.skills.rows);
      total.textContent = status.text;
      total.classList.toggle("is-complete", status.complete);
    }
  });
  window.addEventListener("beforeunload", (event) => {
    if (!opened || !draft || draft.publishedAt) return;
    capture();
    if (skillPanel || JSON.stringify(draft.data) !== savedData)
      event.preventDefault();
  });
  window.addEventListener("resize", positionProgress);
  return controller;
}
