/**
 * BedWise AI — Admissions, AI Decision-Support Review & Manual Override Controller
 */
(function (global) {
  "use strict";

  const API = global.BedWiseAPI;
  let allAdmissions = [];
  let selectedStatus = "";

  function setNotice(message, type = "info") {
    const box = document.getElementById("admissions-notice");
    if (!box) return;
    if (!message) {
      box.hidden = true;
      return;
    }
    box.className = `alert alert-${type}`;
    box.textContent = message;
    box.hidden = false;
  }

  function priorityBadgeClass(priority) {
    switch (String(priority || "").toLowerCase()) {
      case "critical":
        return "badge-critical";
      case "high":
        return "badge-high";
      case "moderate":
        return "badge-moderate";
      default:
        return "badge-low";
    }
  }

  function renderAdmissions(list) {
    const table = document.getElementById("admissions-table");
    const tbody = document.getElementById("admissions-tbody");
    const emptyState = document.getElementById("admissions-empty-state");
    const countBadge = document.getElementById("admissions-count");

    countBadge.textContent = `${list.length} Admission${list.length === 1 ? "" : "s"}`;

    if (!list.length) {
      table.hidden = true;
      emptyState.hidden = false;
      tbody.innerHTML = "";
      return;
    }

    table.hidden = false;
    emptyState.hidden = true;

    tbody.innerHTML = list
      .map((adm) => {
        const id = adm._id || adm.admissionId;
        const priority = adm.priorityRecommendation || adm.priority || "Moderate";
        const bedLabel =
          adm.assignedBedNumber || adm.recommendedBedNumber || "Pending Match";
        const status = adm.approvalStatus || "Pending";

        return `
          <tr>
            <td class="mono">${API.escapeHtml(adm.admissionId || id)}</td>
            <td>
              <strong>${API.escapeHtml(adm.patientName || adm.patientId)}</strong>
              <div class="form-hint">${API.escapeHtml(adm.requiredDepartment || "")}</div>
            </td>
            <td><span class="badge ${priorityBadgeClass(priority)}">${API.escapeHtml(priority)}</span></td>
            <td class="mono">${API.escapeHtml(bedLabel)}</td>
            <td><span class="badge badge-neutral">${API.escapeHtml(status)}</span></td>
            <td>
              <button type="button" class="btn btn-primary btn-sm" data-review-adm="${API.escapeHtml(id)}">Review / Override</button>
              ${
                status !== "Discharged"
                  ? `<button type="button" class="btn btn-outline btn-sm" data-discharge-adm="${API.escapeHtml(id)}">Discharge</button>`
                  : ""
              }
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function applyFilter() {
    const filtered = allAdmissions.filter(
      (adm) => !selectedStatus || adm.approvalStatus === selectedStatus
    );
    renderAdmissions(filtered);
  }

  async function loadAdmissions() {
    setNotice("");
    try {
      const result = await API.endpoints.admissions.list();
      allAdmissions = result.admissions || result.data || [];
      applyFilter();
    } catch (err) {
      allAdmissions = [];
      renderAdmissions([]);
      setNotice(err.message, err.isNetworkError ? "warning" : "error");
    }
  }

  async function handleCreateAdmission(event) {
    event.preventDefault();

    const payload = {
      patientId: document.getElementById("adm-patient-id").value.trim(),
      requiredDepartment: document.getElementById("adm-department").value,
      preferredBedType: document.getElementById("adm-bed-type").value,
      emergencyIndicator:
        document.getElementById("adm-emergency-flag").value === "true",
      vitalSigns: document.getElementById("adm-vitals").value.trim(),
      isolationRequired:
        document.getElementById("adm-isolation").value === "true",
      symptoms: document.getElementById("adm-symptoms").value.trim(),
    };

    if (
      !payload.patientId ||
      !payload.requiredDepartment ||
      !payload.vitalSigns ||
      !payload.symptoms
    ) {
      API.showToast(
        "Complete patient ID, department, vitals, and clinical observations.",
        "error"
      );
      return;
    }

    const submitBtn = document.getElementById("adm-submit-btn");
    submitBtn.disabled = true;

    try {
      await API.endpoints.admissions.create(payload);
      API.showToast(
        "Admission submitted for clinical priority analysis.",
        "success"
      );
      API.closeModal("admission-create-modal");
      document.getElementById("admission-create-form").reset();
      loadAdmissions();
    } catch (err) {
      API.showToast(err.message, "error");
    } finally {
      submitBtn.disabled = false;
    }
  }

  function openReviewModal(adm) {
    document.getElementById("review-admission-id").value =
      adm._id || adm.admissionId;
    document.getElementById("review-explanation").textContent =
      adm.recommendationReason ||
      "Priority recommendation derived from clinical triage indicators.";
    document.getElementById("review-uncertainty").textContent = adm.missingInfo
      ? `Missing / Uncertain Information: ${adm.missingInfo}`
      : "No missing clinical observations flagged.";

    document.getElementById("review-priority").value =
      adm.priorityRecommendation || "Moderate";
    document.getElementById("review-bed-id").value =
      adm.assignedBedId || adm.recommendedBedId || "";
    document.getElementById("review-reason").value = "";

    API.openModal("admission-review-modal");
  }

  async function handleReviewSubmit(event) {
    event.preventDefault();
    const id = document.getElementById("review-admission-id").value;
    const payload = {
      decision: document.getElementById("review-decision").value,
      priority: document.getElementById("review-priority").value,
      bedId: document.getElementById("review-bed-id").value.trim(),
      reason: document.getElementById("review-reason").value.trim(),
    };

    if (!payload.reason) {
      API.showToast(
        "Provide a clinical reason for the audit log before confirming.",
        "error"
      );
      return;
    }

    const saveBtn = document.getElementById("review-save-btn");
    saveBtn.disabled = true;

    try {
      await API.endpoints.admissions.approve(id, payload);
      API.showToast("Clinician decision recorded.", "success");
      API.closeModal("admission-review-modal");
      loadAdmissions();
    } catch (err) {
      API.showToast(err.message, "error");
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function handleDischarge(id) {
    try {
      await API.endpoints.admissions.discharge(id);
      API.showToast("Patient discharged and bed availability updated.", "success");
      loadAdmissions();
    } catch (err) {
      API.showToast(err.message, "error");
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    document
      .getElementById("open-admission-btn")
      ?.addEventListener("click", () => {
        API.openModal("admission-create-modal");
      });

    document
      .getElementById("refresh-admissions-btn")
      ?.addEventListener("click", loadAdmissions);

    document.querySelectorAll("[data-admission-status]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedStatus = btn.getAttribute("data-admission-status") || "";
        document.querySelectorAll("[data-admission-status]").forEach((chip) => {
          chip.classList.toggle("active", chip === btn);
        });
        applyFilter();
      });
    });

    document
      .getElementById("admission-create-form")
      ?.addEventListener("submit", handleCreateAdmission);

    document
      .getElementById("admission-review-form")
      ?.addEventListener("submit", handleReviewSubmit);

    document
      .getElementById("admissions-tbody")
      ?.addEventListener("click", (event) => {
        const reviewId = event.target.getAttribute("data-review-adm");
        const dischargeId = event.target.getAttribute("data-discharge-adm");

        if (reviewId) {
          const adm = allAdmissions.find(
            (a) => (a._id || a.admissionId) === reviewId
          );
          if (adm) openReviewModal(adm);
        }

        if (dischargeId) {
          handleDischarge(dischargeId);
        }
      });

    loadAdmissions();
  });
})(window);
