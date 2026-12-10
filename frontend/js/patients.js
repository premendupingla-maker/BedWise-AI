/**
 * BedWise AI — Patient Management Controller
 */
(function (global) {
  "use strict";

  const API = global.BedWiseAPI;
  let allPatients = [];

  function setNotice(message, type = "info") {
    const box = document.getElementById("patients-notice");
    if (!box) return;
    if (!message) {
      box.hidden = true;
      return;
    }
    box.className = `alert alert-${type}`;
    box.textContent = message;
    box.hidden = false;
  }

  function renderPatients(list) {
    const table = document.getElementById("patients-table");
    const tbody = document.getElementById("patients-tbody");
    const emptyState = document.getElementById("patients-empty-state");
    const countBadge = document.getElementById("patients-count");

    countBadge.textContent = `${list.length} Record${list.length === 1 ? "" : "s"}`;

    if (!list.length) {
      table.hidden = true;
      emptyState.hidden = false;
      tbody.innerHTML = "";
      return;
    }

    table.hidden = false;
    emptyState.hidden = true;

    tbody.innerHTML = list
      .map((patient) => {
        const id = patient._id || patient.patientId;
        return `
          <tr>
            <td class="mono">${API.escapeHtml(patient.patientId || id)}</td>
            <td><strong>${API.escapeHtml(patient.fullName)}</strong></td>
            <td>${API.escapeHtml(patient.age)} yrs / ${API.escapeHtml(patient.gender)}</td>
            <td>${API.escapeHtml(patient.contactInfo)}</td>
            <td>${API.escapeHtml(API.formatDateTime(patient.createdAt))}</td>
            <td>
              <button type="button" class="btn btn-outline btn-sm" data-view-patient="${API.escapeHtml(id)}">View</button>
              <button type="button" class="btn btn-outline btn-sm" data-edit-patient="${API.escapeHtml(id)}">Edit</button>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function applyFilters() {
    const query = (document.getElementById("patient-search")?.value || "")
      .trim()
      .toLowerCase();
    const gender = document.getElementById("patient-gender-filter")?.value || "";

    const filtered = allPatients.filter((p) => {
      const matchesQuery =
        !query ||
        String(p.patientId || "").toLowerCase().includes(query) ||
        String(p.fullName || "").toLowerCase().includes(query);
      const matchesGender = !gender || p.gender === gender;
      return matchesQuery && matchesGender;
    });

    renderPatients(filtered);
  }

  async function loadPatients() {
    setNotice("");
    try {
      const result = await API.endpoints.patients.list();
      allPatients = result.patients || result.data || [];
      applyFilters();
    } catch (err) {
      allPatients = [];
      renderPatients([]);
      setNotice(err.message, err.isNetworkError ? "warning" : "error");
    }
  }

  function openPatientForm(patient = null) {
    const title = document.getElementById("patient-modal-title");
    const form = document.getElementById("patient-form");
    form.reset();

    document.getElementById("patient-record-id").value = patient?._id || "";
    document.getElementById("patient-code").value = patient?.patientId || "";
    document.getElementById("patient-name").value = patient?.fullName || "";
    document.getElementById("patient-age").value = patient?.age ?? "";
    document.getElementById("patient-gender").value = patient?.gender || "";
    document.getElementById("patient-contact").value = patient?.contactInfo || "";
    document.getElementById("patient-medical-info").value =
      patient?.medicalInfo || "";
    document.getElementById("patient-observations").value =
      patient?.observations || "";

    title.textContent = patient ? "Update Patient Record" : "Register New Patient";
    API.openModal("patient-form-modal");
  }

  function openPatientDetails(patient) {
    const body = document.getElementById("patient-detail-body");
    body.innerHTML = `
      <div class="detail-grid">
        <div class="detail-item">
          <span class="detail-label">Patient ID</span>
          <span class="detail-value mono">${API.escapeHtml(patient.patientId || patient._id)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Full Name</span>
          <span class="detail-value">${API.escapeHtml(patient.fullName)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Age / Gender</span>
          <span class="detail-value">${API.escapeHtml(patient.age)} / ${API.escapeHtml(patient.gender)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Contact Info</span>
          <span class="detail-value">${API.escapeHtml(patient.contactInfo)}</span>
        </div>
      </div>
      <div class="form-group">
        <span class="form-label">Relevant Medical Information</span>
        <p>${API.escapeHtml(patient.medicalInfo || "None recorded")}</p>
      </div>
      <div class="form-group">
        <span class="form-label">Medical Observations</span>
        <p>${API.escapeHtml(patient.observations || "None recorded")}</p>
      </div>
    `;
    API.openModal("patient-detail-modal");
  }

  async function handleSavePatient(event) {
    event.preventDefault();
    const recordId = document.getElementById("patient-record-id").value;
    const payload = {
      patientId: document.getElementById("patient-code").value.trim(),
      fullName: document.getElementById("patient-name").value.trim(),
      age: Number(document.getElementById("patient-age").value),
      gender: document.getElementById("patient-gender").value,
      contactInfo: document.getElementById("patient-contact").value.trim(),
      medicalInfo: document.getElementById("patient-medical-info").value.trim(),
      observations: document.getElementById("patient-observations").value.trim(),
    };

    if (
      !payload.patientId ||
      !payload.fullName ||
      Number.isNaN(payload.age) ||
      !payload.gender ||
      !payload.contactInfo
    ) {
      API.showToast("Please complete all required patient fields.", "error");
      return;
    }

    const saveBtn = document.getElementById("patient-save-btn");
    saveBtn.disabled = true;

    try {
      if (recordId) {
        await API.endpoints.patients.update(recordId, payload);
        API.showToast("Patient record updated.", "success");
      } else {
        await API.endpoints.patients.create(payload);
        API.showToast("Patient registered.", "success");
      }
      API.closeModal("patient-form-modal");
      loadPatients();
    } catch (err) {
      API.showToast(err.message, "error");
    } finally {
      saveBtn.disabled = false;
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    document
      .getElementById("open-add-patient-btn")
      ?.addEventListener("click", () => openPatientForm());

    document
      .getElementById("refresh-patients-btn")
      ?.addEventListener("click", loadPatients);

    document
      .getElementById("patient-search")
      ?.addEventListener("input", applyFilters);

    document
      .getElementById("patient-gender-filter")
      ?.addEventListener("change", applyFilters);

    document
      .getElementById("patient-form")
      ?.addEventListener("submit", handleSavePatient);

    document
      .getElementById("patients-tbody")
      ?.addEventListener("click", (event) => {
        const viewId = event.target.getAttribute("data-view-patient");
        const editId = event.target.getAttribute("data-edit-patient");

        if (viewId) {
          const patient = allPatients.find(
            (p) => (p._id || p.patientId) === viewId
          );
          if (patient) openPatientDetails(patient);
        }

        if (editId) {
          const patient = allPatients.find(
            (p) => (p._id || p.patientId) === editId
          );
          if (patient) openPatientForm(patient);
        }
      });

    loadPatients();
  });
})(window);
