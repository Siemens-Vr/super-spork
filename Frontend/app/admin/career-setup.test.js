import { createCareerSetup } from "./career-setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createAdminApi } from "./api.js";
import {
  newSetup,
  newSkill,
  skillWeightStatus,
  mergeSetup,
  setupDialog,
  readSetupStep,
} from "./career-setup-views.js";
const can = () => true;
const refs = {
  industries: [{ id: "industry", name: "Manufacturing" }],
  competencies: [],
  scenarios: [],
};
test("draft API uses protected versioned routes with CSRF and encoded draft IDs", async () => {
  const calls = [];
  const api = createAdminApi({
    base: "/api/v1",
    fetcher: async (url, options) => {
      calls.push({ url, ...options });
      return Response.json({
        data: url.endsWith("/csrf") ? { csrfToken: "setup-csrf" } : [],
        meta: {},
      });
    },
  });
  await api.careerSetups({ page: 2, limit: 100 });
  await api.careerSetup("draft/id");
  await api.saveCareerSetup("draft/id", {
    version: 3,
    section: "career",
    value: { title: "PLC" },
    step: 1,
  });
  await api.reviewCareerSetup("draft/id");
  await api.publishCareerSetup("draft/id", { version: 4, confirmed: true });
  assert.ok(
    calls.some((c) => c.url === "/api/v1/admin/career-setups?page=2&limit=100"),
  );
  const save = calls.find((c) => c.method === "PUT");
  assert.equal(save.url, "/api/v1/admin/career-setups/draft%2Fid");
  assert.equal(save.headers["X-CSRF-Token"], "setup-csrf");
  assert.equal(JSON.parse(save.body).version, 3);
  assert.equal(
    calls.at(-1).url,
    "/api/v1/admin/career-setups/draft%2Fid/publish",
  );
});
test("new and resumed drafts preserve saved sections while supplying unsaved step defaults", () => {
  const fresh = newSetup();
  assert.equal(fresh.version, 0);
  assert.equal(fresh.data.assessment.durationMinutes, "10");
  assert.equal(fresh.data.availability.mode, "on-demand");
  const resumed = mergeSetup({
    id: fresh.id,
    version: 8,
    step: 4,
    data: {
      career: {
        title: "PLC Programmer",
        description: "PLC systems",
        industryIds: ["industry"],
      },
    },
  });
  assert.equal(resumed.id, fresh.id);
  assert.equal(resumed.version, 8);
  assert.equal(resumed.step, 4);
  assert.equal(resumed.data.career.title, "PLC Programmer");
  assert.equal(resumed.data.availability.mode, "on-demand");
  const scheduled = mergeSetup({ ...resumed, data: { ...resumed.data, availability: { ...resumed.data.availability, mode: "scheduled" } } });
  assert.equal(scheduled.data.availability.mode, "scheduled");
});
test("step serialization preserves ordered repeated rows, checks, numeric text and hidden mode values", () => {
  const setup = newSetup();
  setup.data.skills.rows.push(newSkill());
  const key = setup.data.skills.rows[0].key;
  const form = new FormData();
  form.set("title", "Core rubric");
  form.append("rowKeys", key);
  for (const [name, value] of Object.entries(setup.data.skills.rows[0]))
    if (name !== "key") form.set(`row.${key}.${name}`, value);
  form.set(`row.${key}.weight`, "75");
  form.set(`row.${key}.competencyId`, "reusable-id");
  const skills = readSetupStep(1, form, setup.data.skills);
  assert.equal(skills.rows[0].key, key);
  assert.equal(skills.rows[0].weight, "75");
  assert.equal(skills.rows[0].competencyId, "reusable-id");
  const scenario = setup.data.scenarios.rows[0],
    questions = new FormData();
  questions.append("rowKeys", scenario.key);
  questions.append(`row.${scenario.key}.competencyKeys`, key);
  assert.deepEqual(
    readSetupStep(3, questions, setup.data.scenarios).rows[0].competencyKeys,
    [key],
  );
  const availability = new FormData();
  availability.set("mode", "on-demand");
  availability.set("onDemandCapacity", "5");
  availability.set("requiresEquipment", "true");
  const values = readSetupStep(4, availability, setup.data.availability);
  assert.equal(values.capacity, "1");
  assert.equal(values.requiresEquipment, true);
  assert.equal(values.onDemandCapacity, "5");
});
test("wizard escapes private content, reuses only approved scenarios, and respects separate editing permissions", () => {
  const draft = newSetup();
  draft.step = 3;
  draft.data.scenarios.rows[0].evaluationCriteria = "<script>private</script>";
  const html = setupDialog(
    draft,
    {
      ...refs,
      scenarios: [
        { id: "approved", title: "Approved", approved: true },
        { id: "draft", title: "Unreviewed", approved: false },
      ],
    },
    can,
  );
  assert.match(html, /&lt;script&gt;private/);
  assert.doesNotMatch(html, /<script>|Unreviewed/);
  assert.match(html, /value="approved"/);
  const careerOnly = setupDialog(draft, refs, (p) => p === "careers.manage");
  assert.doesNotMatch(careerOnly, /&lt;script&gt;private/);
  assert.match(careerOnly, /<fieldset disabled>/);
  draft.step = 0;
  const assessorOnly = setupDialog(
    draft,
    refs,
    (p) => p === "assessments.manage",
  );
  assert.match(assessorOnly, /<fieldset disabled>/);
});
test("review requires server readiness and explicit approval while unconfirmed writes offer recovery", () => {
  const draft = newSetup();
  draft.step = 5;
  draft.version = 5;
  const blocked = setupDialog(draft, refs, can, {
    review: {
      ready: false,
      issues: [{ step: 1, message: "Weights must total 100" }],
    },
  });
  assert.match(blocked, /data-setup-submit disabled/);
  assert.match(blocked, /Weights must total 100/);
  const ready = setupDialog(draft, refs, can, {
    review: { ready: true, issues: [] },
  });
  assert.match(ready, /name="confirmed" type="checkbox"/);
  assert.doesNotMatch(ready, /data-setup-submit disabled/);
  const limited = setupDialog(draft, refs, (p) => p === "careers.manage", {
    review: { ready: false, issues: [] },
  });
  assert.match(limited, /both career and assessment management permissions/);
  const unknown = setupDialog(draft, refs, can, { uncertain: true });
  assert.match(unknown, /Reload saved draft/);
  assert.match(unknown, /Close without saving/);
});

async function controllerFixture(run) {
  const previousDocument = globalThis.document,
    previousWindow = globalThis.window;
  const handlers = new Map();
  globalThis.document = {
    addEventListener(name, callback) {
      handlers.set(name, callback);
    },
    querySelector() {
      return null;
    },
    getElementById() {
      return null;
    },
  };
  globalThis.window = { addEventListener() {} };
  try {
    await run(handlers);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
}
test("a late draft read cannot reopen private content after logout or an account change", async () =>
  controllerFixture(async () => {
    let finish;
    const views = [],
      saved = { ...newSetup(), version: 2, step: 3 };
    saved.data.scenarios.rows[0].evaluationCriteria =
      "PRIVATE SCENARIO MUST NOT RETURN";
    let state = { auth: "ready", user: { id: "first-admin" } };
    const controller = createCareerSetup({
      client: {
        careerSetup: () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      },
      can,
      session: () => state,
      openDialog: (html) => views.push(html),
      closeDialog() {},
      refresh() {},
      authError() {},
    });
    const pending = controller.start(refs, saved.id, null);
    state = { auth: "login", user: null };
    controller.reset();
    finish(saved);
    await pending;
    assert.equal(controller.isOpen(), false);
    assert.equal(views.length, 1);
    assert.ok(
      views.every((html) => !html.includes("PRIVATE SCENARIO MUST NOT RETURN")),
    );
  }));
test("late draft saves cannot refresh or close a different administrator session", async () =>
  controllerFixture(async () => {
    let finish,
      writes = 0,
      refreshed = 0,
      closed = 0;
    const saved = { ...newSetup(), version: 2 };
    let state = { auth: "ready", user: { id: "first-admin" } };
    const controller = createCareerSetup({
      client: {
        careerSetup: async () => saved,
        saveCareerSetup: () => {
          writes++;
          return new Promise((resolve) => {
            finish = resolve;
          });
        },
      },
      can,
      session: () => state,
      openDialog() {},
      closeDialog() {
        closed++;
      },
      refresh() {
        refreshed++;
      },
      authError() {},
    });
    await controller.start(refs, saved.id, null);
    const pending = controller.saveClose();
    state = { auth: "ready", user: { id: "second-admin" } };
    controller.reset();
    finish({ ...saved, version: 3 });
    await pending;
    assert.equal(writes, 1);
    assert.equal(refreshed, 0);
    assert.equal(closed, 0);
    assert.equal(controller.isOpen(), false);
  }));
test("MFA failures discard the wizard and uncertain saves require an explicit read before retrying", async () =>
  controllerFixture(async () => {
    let authGates = 0;
    const state = { auth: "ready", user: { id: "admin" } },
      saved = { ...newSetup(), version: 2 };
    const blocked = createCareerSetup({
      client: {
        careerSetup: async () => {
          throw Object.assign(new Error("Verify MFA"), {
            status: 403,
            code: "MFA_REQUIRED",
          });
        },
      },
      can,
      session: () => state,
      openDialog() {},
      closeDialog() {},
      refresh() {},
      authError() {
        authGates++;
      },
    });
    await blocked.start(refs, saved.id, null);
    assert.equal(authGates, 1);
    assert.equal(blocked.isOpen(), false);
    let writes = 0,
      reads = 0,
      fail = true;
    const views = [];
    const controller = createCareerSetup({
      client: {
        careerSetup: async () => {
          reads++;
          return saved;
        },
        saveCareerSetup: async () => {
          writes++;
          if (fail)
            throw Object.assign(new Error("Unconfirmed write"), {
              status: 0,
              code: "NETWORK_ERROR",
            });
          return { ...saved, version: 3 };
        },
      },
      can,
      session: () => state,
      openDialog: (html) => views.push(html),
      closeDialog() {},
      refresh() {},
      authError() {},
    });
    await controller.start(refs, saved.id, null);
    await controller.saveClose();
    await controller.saveClose();
    assert.equal(writes, 1);
    assert.match(views.at(-1), /Reload saved draft/);
    fail = false;
    await controller.reload();
    await controller.saveClose();
    assert.equal(reads, 2);
    assert.equal(writes, 2);
    assert.equal(controller.isOpen(), false);
  }));

test("skills table starts empty, preserves saved definitions and shows weight guidance", () => {
  const draft = newSetup();
  draft.step = 1;
  let html = setupDialog(draft, refs, can);
  assert.match(html, /No competencies added yet/);
  assert.match(html, /Create competency/);
  assert.match(html, /Select existing competencies/);
  assert.doesNotMatch(html, /name="skill.description"/);
  const row = {
    ...newSkill(),
    code: "MECH_DESIGN",
    name: "Design <review>",
    description: "Definition retained",
    learningObjective: "Objective retained",
    learningResources: "https://example.com/resource",
    weight: "25",
  };
  draft.data.skills.rows.push(row);
  html = setupDialog(draft, refs, can);
  assert.match(html, /<table class="setup-skills-table">/);
  assert.match(html, /Design &lt;review&gt;/);
  assert.doesNotMatch(html, /<textarea/);
  assert.match(html, /75% remaining/);
  const inline = new FormData();
  inline.set("title", "Core");
  inline.append("rowKeys", row.key);
  inline.set(`row.${row.key}.weight`, "100");
  inline.set(`row.${row.key}.requiredScore`, "80");
  const updated = readSetupStep(1, inline, draft.data.skills);
  assert.equal(updated.rows[0].description, row.description);
  assert.equal(updated.rows[0].learningResources, row.learningResources);
  assert.equal(updated.rows[0].requiredScore, "80");
  assert.equal(skillWeightStatus(updated.rows).complete, true);
  assert.match(
    skillWeightStatus([{ weight: "60" }, { weight: "50" }]).text,
    /10% over/,
  );
  assert.equal(
    skillWeightStatus([{ weight: "" }, { weight: "100" }]).complete,
    false,
  );
  const existing = { ...row, competencyId: "existing" };
  assert.equal(
    readSetupStep(1, inline, { rows: [existing] }).rows[0].competencyId,
    "existing",
  );
});
test("competency picker excludes selected references and editor keeps shared definitions read-only", () => {
  const draft = newSetup();
  draft.step = 1;
  draft.data.skills.rows.push({ ...newSkill(), competencyId: "used" });
  const references = {
    ...refs,
    competencies: [
      { id: "used", code: "USED", name: "Selected skill" },
      {
        id: "available",
        code: "PUMP",
        name: "Pump <analysis>",
        description: "Fluid systems",
      },
    ],
  };
  const picker = setupDialog(draft, references, can, {
    skillPanel: { mode: "select", selectedIds: [] },
  });
  assert.match(picker, /data-setup-skill-search/);
  assert.match(picker, /name="selectedCompetencies" value="available"/);
  assert.doesNotMatch(picker, /value="used"/);
  assert.match(picker, /Pump &lt;analysis&gt;/);
  const editor = setupDialog(draft, references, can, {
    skillPanel: {
      mode: "edit",
      row: { ...newSkill(), competencyId: "available" },
    },
  });
  assert.match(editor, /shared competency definition is read-only/);
  assert.doesNotMatch(
    editor,
    /name="skill.code"|name="skill.name"|name="skill.description"/,
  );
  assert.match(editor, /name="skill.learningObjective"/);
});

async function skillsControllerFixture(run) {
  await controllerFixture(async (handlers) => {
    const NativeFormData = globalThis.FormData;
    let activeForm = null;
    globalThis.FormData = class extends NativeFormData {
      constructor(value) {
        super();
        if (value instanceof NativeFormData) return value;
      }
    };
    document.querySelector = (query) =>
      query === "[data-career-setup-form]" ? activeForm : null;
    const saved = { ...newSetup(), version: 1, step: 1 },
      views = [],
      writes = [];
    const existing = {
      id: "existing",
      code: "PUMP",
      name: "Fluid systems",
      description: "Investigate fluid systems",
    };
    const references = { ...refs, competencies: [existing] };
    const controller = createCareerSetup({
      client: {
        careerSetup: async () => structuredClone(saved),
        saveCareerSetup: async (_id, payload) => {
          writes.push(structuredClone(payload));
          return {
            version: payload.version + 1,
            data: { [payload.section]: structuredClone(payload.value) },
          };
        },
      },
      can,
      session: () => ({ auth: "ready", user: { id: "admin" } }),
      openDialog: (html) => {
        activeForm = null;
        views.push(html);
      },
      closeDialog() {},
      refresh() {},
      authError() {},
    });
    const click = (action, key) =>
      handlers.get("click")({
        target: { closest: () => ({ dataset: { setupAction: action, key } }) },
      });
    const fill = (values) => {
      activeForm = new NativeFormData();
      for (const [name, value] of Object.entries(values))
        for (const v of Array.isArray(value) ? value : [value])
          activeForm.append(name, v);
    };
    const submit = () =>
      handlers.get("submit")({
        target: { matches: () => true },
        preventDefault() {},
      });
    try {
      await controller.start(references, saved.id);
      await run({ click, fill, submit, controller, views, writes, saved });
    } finally {
      globalThis.FormData = NativeFormData;
    }
  });
}
test("create, cancel, edit, inline scoring and resume preserve competency details in the saved draft", async () =>
  skillsControllerFixture(
    async ({ click, fill, submit, controller, views, writes, saved }) => {
      click("create-skill");
      fill({ "skill.code": "DISCARD", "skill.name": "Discard me" });
      click("cancel-skill");
      assert.doesNotMatch(views.at(-1), /DISCARD/);
      click("create-skill");
      fill({
        "skill.code": "MECH_DESIGN",
        "skill.name": "Mechanical design",
        "skill.description": "Analyse loads and stresses",
        "skill.weight": "25",
        "skill.requiredScore": "70",
        "skill.learningObjective": "Justify the design",
        "skill.learningResources": "https://example.com/design",
      });
      submit();
      assert.match(views.at(-1), /Mechanical design/);
      assert.match(views.at(-1), /75% remaining/);
      const key = views.at(-1).match(/name="rowKeys" value="([^"]+)"/)[1];
      click("edit-skill", key);
      fill({ "skill.description": "Updated definition" });
      submit();
      fill({
        title: "Mechanical core",
        rowKeys: key,
        [`row.${key}.weight`]: "100",
        [`row.${key}.requiredScore`]: "80",
      });
      await controller.saveClose();
      const row = writes.at(-1).value.rows[0];
      assert.equal(row.description, "Updated definition");
      assert.equal(row.weight, "100");
      assert.equal(row.requiredScore, "80");
      assert.equal(row.learningObjective, "Justify the design");
      assert.equal(row.learningResources, "https://example.com/design");
      saved.data.skills = writes.at(-1).value;
      await controller.start(refs, saved.id);
      assert.match(views.at(-1), /Mechanical design/);
      assert.match(views.at(-1), /weights total 100%/);
    },
  ));
test("batch selection prevents duplicate references and the final competency can be removed without changing other saved sections", async () =>
  skillsControllerFixture(
    async ({ click, fill, submit, controller, views, writes, saved }) => {
      saved.data.scenarios.rows[0].competencyKeys = ["unrelated"];
      // Re-read the fixture with the existing scenario linkage.
      await controller.reload();
      click("select-skills");
      fill({ selectedCompetencies: ["existing", "existing"] });
      submit();
      assert.equal((views.at(-1).match(/name="rowKeys"/g) || []).length, 1);
      const key = views.at(-1).match(/name="rowKeys" value="([^"]+)"/)[1];
      click("edit-skill", key);
      fill({ "skill.learningObjective": "Diagnose fluid problems" });
      submit();
      await controller.saveClose();
      assert.equal(writes.at(-1).value.rows[0].competencyId, "existing");
      saved.data.skills = writes.at(-1).value;
      saved.data.scenarios.rows[0].competencyKeys.push(key);
      await controller.start(
        {
          ...refs,
          competencies: [
            { id: "existing", name: "Fluid systems", code: "PUMP" },
          ],
        },
        saved.id,
      );
      click("remove-row", key);
      assert.match(views.at(-1), /No competencies added yet/);
      await controller.saveClose();
      assert.deepEqual(writes.at(-1).value.rows, []);
      assert.deepEqual(saved.data.scenarios.rows[0].competencyKeys, [
        "unrelated",
        key,
      ]);
    },
  ));
test("invalid or duplicate new competencies remain editable, and close saves unfinished editor work", async () =>
  skillsControllerFixture(
    async ({ click, fill, submit, controller, views, writes }) => {
      click("create-skill");
      fill({
        "skill.code": "PUMP",
        "skill.name": "Pump analysis",
        "skill.description": "Analyse pump systems",
      });
      submit();
      assert.match(views.at(-1), /code already exists/);
      fill({ "skill.code": "MECH_NEW", "skill.name": "Partial" });
      await controller.saveClose();
      assert.equal(writes.at(-1).value.rows[0].code, "MECH_NEW");
      assert.equal(
        writes.at(-1).value.rows[0].description,
        "Analyse pump systems",
      );
      assert.equal(controller.isOpen(), false);
    },
  ));
