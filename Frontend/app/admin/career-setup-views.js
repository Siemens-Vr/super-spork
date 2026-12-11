import { escapeHtml as e } from "../../components/html.js";
export const setupSteps = [
  "Career",
  "Skills & scoring",
  "Assessment",
  "Scenarios",
  "Availability",
  "Review & publish",
];
export const setupKeys = [
  "career",
  "skills",
  "assessment",
  "scenarios",
  "availability",
];
export const setupPermission = (step) =>
  step < 2 ? "careers.manage" : "assessments.manage";
export const newSkill = () => ({
  key: crypto.randomUUID(),
  code: "",
  name: "",
  description: "",
  weight: "100",
  requiredScore: "70",
  learningObjective: "",
  learningResources: "",
});
export const newScenario = () => ({
  key: crypto.randomUUID(),
  code: "",
  title: "",
  prompt: "",
  evaluationCriteria: "",
  maxFollowups: "2",
  competencyKeys: [],
});
export function newSetup() {
  return {
    id: crypto.randomUUID(),
    version: 0,
    step: 0,
    data: {
      career: { title: "", description: "", industryIds: [] },
      skills: { title: "", rows: [] },
      assessment: {
        title: "",
        durationMinutes: "10",
        instructions: "",
        language: "en",
        allowText: true,
        requiresAuthenticatedIdentity: false,
        requiresAuthenticatedAcademic: false,
        cameraPurpose:
          "Camera and microphone checks are required. Camera preview stays on your device; no video is recorded or uploaded.",
        accommodationInstructions:
          "Contact your assessment provider if a required device is unavailable. Text input does not waive device requirements.",
      },
      scenarios: { rows: [newScenario()] },
      availability: {
        mode: "on-demand",
        requiresSupervision: false,
        requiresEquipment: false,
        onDemandCapacity: "1",
        startsAt: "",
        endsAt: "",
        timezone: "Africa/Nairobi",
        capacity: "1",
        minNoticeMinutes: "60",
        maxHorizonDays: "90",
        cancellationNoticeMinutes: "60",
        rescheduleLimit: "2",
      },
    },
  };
}
export function mergeSetup(saved) {
  const defaults = newSetup();
  return {
    ...defaults,
    ...saved,
    data: Object.fromEntries(
      setupKeys.map((key) => [
        key,
        { ...defaults.data[key], ...saved.data?.[key] },
      ]),
    ),
  };
}
export function readSetupStep(step, formData, previous) {
  const text = (name, fallback = "") => formData.get(name) ?? fallback;
  const bool = (name) => text(name) === "true";
  if (step === 0)
    return {
      title: text("title"),
      description: text("description"),
      industryIds: formData.getAll("industryIds"),
    };
  if (step === 1 || step === 3)
    return {
      ...(step === 1 ? { title: text("title") } : {}),
      rows: formData.getAll("rowKeys").map((key) => {
        const old = previous.rows.find((r) => r.key === key) || {};
        const prefix = `row.${key}.`,
          refName = step === 1 ? "competencyId" : "scenarioId";
        const fields =
          step === 1
            ? [
                "code",
                "name",
                "description",
                "weight",
                "requiredScore",
                "learningObjective",
                "learningResources",
              ]
            : ["code", "title", "prompt", "evaluationCriteria", "maxFollowups"];
        const row = {
          key,
          ...Object.fromEntries(
            fields.map((name) => [name, text(prefix + name, old[name] || "")]),
          ),
        };
        const reference = text(prefix + refName, old[refName] || "");
        if (reference) row[refName] = reference;
        if (step === 3)
          row.competencyKeys = formData.getAll(prefix + "competencyKeys");
        return row;
      }),
    };
  if (step === 2)
    return {
      ...Object.fromEntries(
        [
          "title",
          "durationMinutes",
          "instructions",
          "language",
          "cameraPurpose",
          "accommodationInstructions",
        ].map((name) => [name, text(name)]),
      ),
      ...Object.fromEntries(
        [
          "allowText",
          "requiresAuthenticatedIdentity",
          "requiresAuthenticatedAcademic",
        ].map((name) => [name, bool(name)]),
      ),
    };
  if (step === 4)
    return {
      ...Object.fromEntries(
        [
          "mode",
          "onDemandCapacity",
          "startsAt",
          "endsAt",
          "timezone",
          "capacity",
          "minNoticeMinutes",
          "maxHorizonDays",
          "cancellationNoticeMinutes",
          "rescheduleLimit",
        ].map((name) => [name, text(name, previous[name])]),
      ),
      requiresSupervision: bool("requiresSupervision"),
      requiresEquipment: bool("requiresEquipment"),
    };
}
const input = (label, name, value = "", attrs = "", type = "text") =>
  `<div class="field"><label for="setup-field-${e(name)}">${e(label)}</label><input id="setup-field-${e(name)}" name="${e(name)}" value="${e(value)}" type="${type}" ${attrs}></div>`;
const area = (label, name, value = "", max = 4000) =>
  `<div class="field"><label for="setup-field-${e(name)}">${e(label)}</label><textarea id="setup-field-${e(name)}" name="${e(name)}" maxlength="${max}" rows="3">${e(value)}</textarea></div>`;
const select = (label, name, value, options) =>
  `<div class="field"><label for="setup-field-${e(name)}">${e(label)}</label><select id="setup-field-${e(name)}" name="${e(name)}">${options.map(([v, label]) => `<option value="${e(v)}" ${String(value) === String(v) ? "selected" : ""}>${e(label)}</option>`).join("")}</select></div>`;
const yesNo = (label, name, value) =>
  select(label, name, String(value), [
    ["false", "No"],
    ["true", "Yes"],
  ]);
const number = (label, name, value, min, max) =>
  input(label, name, value, `min="${min}" max="${max}" step="1"`, "number");
const action = (label, name, extra = "") =>
  `<button type="button" class="btn subtle" data-setup-action="${name}" ${extra}>${e(label)}</button>`;
const skillName = (row, refs) =>
  refs.competencies.find((c) => c.id === row.competencyId)?.name ||
  row.name ||
  row.code ||
  "Unnamed competency";
export function skillWeightStatus(rows) {
  const total = rows.reduce((sum, row) => sum + (Number(row.weight) || 0), 0);
  const valid =
    rows.length > 0 &&
    rows.every(
      (row) =>
        Number.isInteger(Number(row.weight)) &&
        Number(row.weight) >= 1 &&
        Number(row.weight) <= 100,
    );
  return {
    complete: valid && total === 100,
    text: `Total weight: ${total}% · ${!valid ? "Enter a weight from 1–100 for each competency" : total === 100 ? "Ready — weights total 100%" : total < 100 ? `${100 - total}% remaining` : `${total - 100}% over — reduce the weights`}`,
  };
}
export function readSkillEditor(formData, previous) {
  return {
    ...previous,
    ...Object.fromEntries(
      [
        "code",
        "name",
        "description",
        "weight",
        "requiredScore",
        "learningObjective",
        "learningResources",
      ].map((name) => [
        name,
        String(formData.get(`skill.${name}`) ?? previous[name]).trim(),
      ]),
    ),
  };
}
function skillsTable(skills, refs) {
  const status = skillWeightStatus(skills.rows);
  return `<p>Add the competencies for this career, then assign weights totaling 100%.</p>${input("Core framework title", "title", skills.title, 'maxlength="200"')}<div class="setup-skills-toolbar"><div><h4>Selected competencies</h4><p>${skills.rows.length} of 100 competencies added</p></div><div class="inline-actions">${action("Select existing competencies", "select-skills", skills.rows.length >= 100 ? "disabled" : "")}${action("Create competency", "create-skill", skills.rows.length >= 100 ? "disabled" : "")}</div></div>${
    skills.rows.length
      ? `<div class="setup-skills-scroll" role="region" aria-label="Selected competencies" tabindex="0"><table class="setup-skills-table"><thead><tr><th scope="col">Competency</th><th scope="col">Code</th><th scope="col">Weight (%)</th><th scope="col">Required score</th><th scope="col">Actions</th></tr></thead><tbody>${skills.rows
          .map((row) => {
            const name = skillName(row, refs),
              definition =
                refs.competencies.find((c) => c.id === row.competencyId) || row;
            return `<tr><td><input type="hidden" name="rowKeys" value="${e(row.key)}"><strong>${e(name)}</strong><small>${row.competencyId ? "Existing competency" : "New competency"}${!row.competencyId && (!row.code || !row.name || !row.description) ? " · Details incomplete" : ""}</small></td><td><span class="setup-skill-code" title="${e(definition.code || "")}">${e(definition.code || "—")}</span></td><td><input aria-label="Weight (%) for ${e(name)}" type="number" name="row.${e(row.key)}.weight" value="${e(row.weight)}" min="1" max="100" step="1"></td><td><input aria-label="Required score for ${e(name)}" type="number" name="row.${e(row.key)}.requiredScore" value="${e(row.requiredScore)}" min="1" max="100" step="1"></td><td><div class="inline-actions">${action("Edit", "edit-skill", `data-key="${e(row.key)}" aria-label="Edit ${e(name)}"`)}${action("Remove", "remove-row", `data-key="${e(row.key)}" aria-label="Remove ${e(name)} from this career"`)}</div></td></tr>`;
          })
          .join("")}</tbody></table></div>`
      : `<div class="setup-skills-empty"><strong>No competencies added yet</strong><p>Select existing competencies or create the first one for this career.</p></div>`
  }<p class="setup-weight-status ${status.complete ? "is-complete" : ""}" data-setup-weight role="status">${e(status.text)}</p><p>Removing a competency only removes it from this career setup.</p>`;
}
function skillPanelFields(panel, draft, refs) {
  if (panel.mode === "select") {
    const used = new Set(draft.data.skills.rows.map((row) => row.competencyId));
    const available = refs.competencies.filter((c) => !used.has(c.id));
    return `<p>Select competencies to add to this career. Their shared definitions stay unchanged.</p>${input("Search competencies", "skillSearch", panel.query || "", "data-setup-skill-search", "search")}<fieldset class="setup-skill-picker"><legend>Available competencies</legend>${available.map((c) => `<label class="check setup-skill-option" data-skill-option data-search="${e(`${c.code} ${c.name} ${c.description || ""}`.toLowerCase())}"><input type="checkbox" name="selectedCompetencies" value="${e(c.id)}" ${panel.selectedIds?.includes(c.id) ? "checked" : ""}><span><strong>${e(c.name)}</strong><small>${e(c.code)}</small></span></label>`).join("")}<p data-skill-no-results ${available.length ? "hidden" : ""}>${available.length ? "No competencies match your search." : "No additional competencies are available. Return to the table to create one."}</p></fieldset><p data-skill-selection-count role="status">${panel.selectedIds?.length || 0} selected</p>`;
  }
  const row = panel.row,
    existing = refs.competencies.find((c) => c.id === row.competencyId);
  return `<p>${panel.mode === "create" ? "Create a competency for this career draft. It will be published with the career after final approval." : "Update this competency’s scoring and learning guidance for this career."}</p>${row.competencyId ? `<div class="setup-skill-definition"><strong>${e(existing?.name || "Existing competency")}</strong><p>${e(existing?.code)}</p><p class="admin-preserve-lines">${e(existing?.description)}</p><p>The shared competency definition is read-only here.</p></div>` : `<div class="form-grid">${input("Competency code", "skill.code", row.code, 'maxlength="60" pattern="[A-Z0-9_-]+"')}${input("Competency name", "skill.name", row.name, 'maxlength="200"')}</div>${area("Skill definition", "skill.description", row.description)}`}<div class="form-grid">${number("Weight (%)", "skill.weight", row.weight, 1, 100)}${number("Required score", "skill.requiredScore", row.requiredScore, 1, 100)}</div><details class="setup-skill-guidance" ${row.learningObjective || row.learningResources ? "open" : ""}><summary>Learning guidance (optional)</summary>${area("Learning objective", "skill.learningObjective", row.learningObjective, 2000)}${area("Resource links (one per line)", "skill.learningResources", row.learningResources, 21000)}</details>`;
}
function choices(label, name, records, selected) {
  return `<fieldset class="content-choices"><legend>${e(label)}</legend>${records.length ? records.map(([id, title]) => `<label class="check"><input type="checkbox" name="${e(name)}" value="${e(id)}" ${selected.includes(id) ? "checked" : ""}><span>${e(title)}</span></label>`).join("") : "<p>Add the required content first.</p>"}</fieldset>`;
}
function stepFields(draft, refs, can) {
  const { data, step } = draft,
    c = data.career;
  if (step === 0)
    return `<p>Define the career applicants will explore. It stays hidden until the final publication.</p>${input("Career title", "title", c.title, 'maxlength="200"')}${area("Career description", "description", c.description)}${choices(
      "Industries (choose 1–10)",
      "industryIds",
      refs.industries.map((i) => [i.id, i.name]),
      c.industryIds,
    )}`;
  if (step === 1) return skillsTable(data.skills, refs);
  if (step === 2) {
    const a = data.assessment;
    return `<p>Set the assessment experience. Camera and microphone checks remain required.</p><div class="form-grid">${input("Assessment title", "title", a.title, 'maxlength="200"')}${number("Duration (minutes)", "durationMinutes", a.durationMinutes, 10, 240)}${input("Interview language", "language", a.language, 'maxlength="20"')}${yesNo("Allow typed answers", "allowText", a.allowText)}${yesNo("Require authenticated identity", "requiresAuthenticatedIdentity", a.requiresAuthenticatedIdentity)}${yesNo("Require authenticated academic evidence", "requiresAuthenticatedAcademic", a.requiresAuthenticatedAcademic)}</div>${area("Applicant instructions", "instructions", a.instructions)}${area("Camera and microphone purpose", "cameraPurpose", a.cameraPurpose, 1000)}${area("Device and accommodation guidance", "accommodationInstructions", a.accommodationInstructions, 1000)}`;
  }
  if (step === 3) {
    if (!can("assessments.manage"))
      return "<p>An assessment administrator adds and reviews the private questions and evaluation criteria.</p>";
    return `<p>Write the questions and private expected-answer guidance, or reuse approved scenarios. Cover every competency from Skills & scoring.</p>${data.scenarios.rows
      .map((row, i) => {
        const n = (name) => `row.${row.key}.${name}`,
          existing = refs.scenarios.find((s) => s.id === row.scenarioId);
        return `<section class="content-edit-row"><h3>Scenario ${i + 1}</h3><input type="hidden" name="rowKeys" value="${row.key}">${select("Scenario source", n("scenarioId"), row.scenarioId || "", [["", "Create a new scenario"], ...refs.scenarios.filter((s) => s.approved).map((s) => [s.id, `${s.title} · ${s.code} v${s.version}`])])}${
          row.scenarioId
            ? `<h3>Applicant question</h3><p class="admin-preserve-lines">${e(existing?.prompt)}</p><h3>Private evaluation criteria</h3><p class="admin-preserve-lines">${e(existing?.evaluationCriteria)}</p>`
            : `<div class="form-grid">${input("Scenario code", n("code"), row.code, 'maxlength="60" pattern="[A-Z0-9_-]+"')}${input("Scenario title", n("title"), row.title, 'maxlength="200"')}${number("Maximum follow-ups", n("maxFollowups"), row.maxFollowups, 0, 3)}</div>${area("Applicant question", n("prompt"), row.prompt, 6000)}${area("Private evaluation criteria", n("evaluationCriteria"), row.evaluationCriteria, 6000)}${choices(
                "Assessed competencies",
                n("competencyKeys"),
                data.skills.rows.map((s) => [s.key, skillName(s, refs)]),
                row.competencyKeys,
              )}`
        }<div class="inline-actions">${action("Move up", "move-up", `data-key="${row.key}" ${i === 0 ? "disabled" : ""}`)}${action("Move down", "move-down", `data-key="${row.key}" ${i === data.scenarios.rows.length - 1 ? "disabled" : ""}`)}${action("Remove scenario", "remove-row", `data-key="${row.key}" ${data.scenarios.rows.length === 1 ? "disabled" : ""}`)}</div></section>`;
      })
      .join("")}${action("Add scenario", "add-row")}`;
  }
  if (step === 4) {
    const a = data.availability;
    return `<p>Choose when applicants can take the assessment. Immediate access is available only without supervision or equipment.</p>${select(
      "Assessment delivery",
      "mode",
      a.mode,
      [
        ["scheduled", "Scheduled bookings"],
        ["on-demand", "On demand"],
      ],
    )}<div class="form-grid">${yesNo("Requires supervision", "requiresSupervision", a.requiresSupervision)}${yesNo("Requires equipment", "requiresEquipment", a.requiresEquipment)}</div>${
      a.mode === "on-demand"
        ? number(
            "Concurrent immediate places",
            "onDemandCapacity",
            a.onDemandCapacity,
            1,
            100,
          )
        : `<div class="form-grid">${select(
            "Timezone for entered times",
            "timezone",
            a.timezone,
            [
              ["Africa/Nairobi", "Africa/Nairobi (EAT)"],
              ["UTC", "UTC"],
            ],
          )}${input("Window start", "startsAt", a.startsAt, "", "datetime-local")}${input("Window end", "endsAt", a.endsAt, "", "datetime-local")}${number("Capacity per slot", "capacity", a.capacity, 1, 100)}${number("Minimum booking notice (minutes)", "minNoticeMinutes", a.minNoticeMinutes, 0, 10080)}${number("Booking horizon (days)", "maxHorizonDays", a.maxHorizonDays, 1, 365)}${number("Change / cancellation notice (minutes)", "cancellationNoticeMinutes", a.cancellationNoticeMinutes, 0, 10080)}${number("Maximum reschedules", "rescheduleLimit", a.rescheduleLimit, 0, 10)}</div><p>The window must fit the assessment duration and start within your booking notice and horizon.</p>`
    }`;
  }
  const rows = data.scenarios.rows;
  return `<p>Review the complete setup. Publishing approves the core framework and new scenarios, activates the career and assessment, and opens the configured delivery capacity together.</p><dl class="setup-review"><dt>Career</dt><dd>${e(c.title)}<p>${e(c.description)}</p><p>${e(c.industryIds.map((id) => refs.industries.find((i) => i.id === id)?.name || id).join(", "))}</p></dd><dt>Skills & scoring</dt><dd>${e(data.skills.title)}<ul>${data.skills.rows.map((s) => `<li>${e(skillName(s, refs))}: weight ${e(s.weight)}%, required score ${e(s.requiredScore)}${s.competencyId ? " · existing definition" : " · new definition"}${s.description ? `<p>${e(s.description)}</p>` : ""}${s.learningObjective ? `<p>Learning objective: ${e(s.learningObjective)}</p>` : ""}${s.learningResources ? `<p class="admin-preserve-lines">Resources: ${e(s.learningResources)}</p>` : ""}</li>`).join("")}</ul></dd><dt>Assessment</dt><dd>${e(data.assessment.title)} · ${e(data.assessment.durationMinutes)} minutes · ${e(data.assessment.language)}<p>${e(data.assessment.instructions)}</p><p>Typed answers: ${data.assessment.allowText ? "Yes" : "No"} · Authenticated identity: ${data.assessment.requiresAuthenticatedIdentity ? "Required" : "Not required"} · Authenticated academic evidence: ${data.assessment.requiresAuthenticatedAcademic ? "Required" : "Not required"}</p><p>${e(data.assessment.cameraPurpose)}</p><p>${e(data.assessment.accommodationInstructions)}</p></dd><dt>Scenarios (in order)</dt><dd>${
    can("assessments.manage")
      ? `<ol>${rows
          .map((s) => {
            const r = refs.scenarios.find((r) => r.id === s.scenarioId) || s;
            const assessed = s.scenarioId
              ? data.skills.rows.filter((skill) =>
                  r.competencyIds?.includes(skill.competencyId || skill.key),
                )
              : data.skills.rows.filter((skill) =>
                  s.competencyKeys.includes(skill.key),
                );
            return `<li><strong>${e(r.title)}</strong><p class="admin-preserve-lines">${e(r.prompt)}</p><p class="admin-preserve-lines"><strong>Private evaluation criteria:</strong> ${e(r.evaluationCriteria)}</p><p>Assessed competencies: ${e(assessed.map((skill) => skillName(skill, refs)).join(", "))}</p><p>Follow-ups: ${e(r.maxFollowups)} · ${s.scenarioId ? "Approved reusable scenario" : "New scenario to approve"}</p></li>`;
          })
          .join("")}</ol>`
      : "Private content is reviewed by an assessment administrator."
  }</dd><dt>Availability</dt><dd>${data.availability.mode === "on-demand" ? `On demand · ${e(data.availability.onDemandCapacity)} concurrent places` : `${e(data.availability.startsAt)} – ${e(data.availability.endsAt)} (${e(data.availability.timezone)}) · ${e(data.availability.capacity)} places per slot`}<p>Supervision: ${data.availability.requiresSupervision ? "Required" : "Not required"} · Equipment: ${data.availability.requiresEquipment ? "Required" : "Not required"}</p>${data.availability.mode === "scheduled" ? `<p>Minimum notice: ${e(data.availability.minNoticeMinutes)} minutes · Horizon: ${e(data.availability.maxHorizonDays)} days · Change notice: ${e(data.availability.cancellationNoticeMinutes)} minutes · Reschedules: ${e(data.availability.rescheduleLimit)}</p>` : ""}</dd></dl><p>The deployment must also have a configured AI interviewer and working document storage and scanning.</p>`;
}
export function setupDialog(
  draft,
  refs,
  can,
  {
    error = "",
    review,
    uncertain = false,
    skillPanel = null,
    dirty = false,
  } = {},
) {
  const step = draft.step,
    editable = step < 5 && can(setupPermission(step)),
    publish = can("careers.manage") && can("assessments.manage");
  const issues = review?.issues || [];
  const panel = step === 1 && editable ? skillPanel : null;
  const panelTitle =
    panel?.mode === "select"
      ? "Select existing competencies"
      : panel?.mode === "create"
        ? "Create competency"
        : "Edit competency";
  return `<dialog class="admin-modal admin-content-modal career-setup-modal" data-career-setup aria-labelledby="setup-title"><header><h2 id="setup-title">${draft.publishedAt ? "Career published" : "Set up a career"}</h2><button type="button" class="icon-button" data-setup-action="save-close" aria-label="${draft.publishedAt ? "Close" : "Save draft and close"}">×</button></header><div class="admin-modal-body"><nav class="setup-progress" aria-label="Career setup progress">${setupSteps.map((title, i) => `<button type="button" data-setup-action="step" data-step="${i}" ${draft.publishedAt || panel ? "disabled" : ""} ${step === i ? 'aria-current="step"' : ""}><span>${i + 1}</span>${e(title)}</button>`).join("")}</nav><p class="setup-save-status">${draft.publishedAt ? "Published successfully. The career and assessment are now available to eligible applicants." : `${dirty ? "Unsaved changes" : draft.version ? "Saved draft" : "New draft"} · Continue, Back and Save draft save your progress. Nothing is visible to applicants until publication.`}</p><div id="setup-error" class="admin-error" role="alert" tabindex="-1" ${error ? "" : "hidden"}>${e(error)}</div>${uncertain ? `<p>The last outcome is unconfirmed. Reload the saved draft before continuing.</p><div class="inline-actions">${action("Reload saved draft", "reload")}${action("Close without saving", "discard-close")}</div>` : ""}${draft.publishedAt ? `<p><strong>${e(draft.data.career.title)}</strong> and its assessment are published. Use the content tabs for future versions.</p>${action("Done", "done")}` : `<h3 tabindex="-1" id="setup-step-title">${panel ? e(panelTitle) : `${step + 1}. ${e(setupSteps[step])}`}</h3>${step < 5 && !editable ? "<p>You can view this step. An administrator with the relevant management permission must save changes.</p>" : ""}<form data-career-setup-form novalidate><fieldset ${!editable && step < 5 ? "disabled" : ""}>${panel ? skillPanelFields(panel, draft, refs) : stepFields(draft, refs, can)}</fieldset>${step === 5 ? `<section class="setup-checklist" aria-label="Publication checks">${review ? `<p>${review.ready ? "All required setup checks passed." : "Complete these items before publication:"}</p>${issues.length ? `<ul>${issues.map((i) => `<li>${action(`${setupSteps[i.step]}: ${i.message}`, "step", `data-step="${i.step}"`)}</li>`).join("")}</ul>` : ""}` : "<p>Checking the saved setup…</p>"}</section>${publish ? '<label class="check"><input name="confirmed" type="checkbox"><span>I reviewed the career, scoring framework, questions, private criteria and delivery settings. I approve this content and confirm publication to eligible applicants.</span></label>' : "<p>Publication requires an administrator with both career and assessment management permissions. Save this draft for the publishing administrator.</p>"}` : ""}<div class="inline-actions content-form-actions">${panel ? action("Cancel", "cancel-skill") : step > 0 ? action("Back", "back") : ""}${action("Save draft & close", "save-close")}${panel ? `<button class="btn primary" data-setup-submit>${panel.mode === "select" ? "Add selected competencies" : panel.mode === "create" ? "Add competency" : "Save competency"}</button>` : step < 5 ? '<button class="btn primary" data-setup-submit>Continue</button>' : `<button class="btn primary" data-setup-submit ${!review?.ready || !publish ? "disabled" : ""}>Approve & publish</button>`}</div></form>`}</div></dialog>`;
}
