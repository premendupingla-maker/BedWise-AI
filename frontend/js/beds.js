/**
 * BedWise AI — Hospital Bed Management Controller
 */
(function (global) {
  "use strict";

  const API = global.BedWiseAPI;
  let allBeds = [];
  let selectedStatus = "";

  function setNotice(message, type = "info") {
    const box = document.getElementById("beds-notice");
    if (!box) return;
    if (!message) {
      box.hidden = true;
      return;
    }
    box.className = `alert alert-${type}`;
    box.textContent = message;
    box.hidden = false;
  }

  function statusBadgeClass(status) {
    switch (status) {
      case "Available":
        return "badge-available";
      case "Occupied":
        return "badge-occupied";
      case "Reserved":
        return "badge-reserved";
      default:
        return "badge-maintenance";
    }
  }

  function renderBeds(list) {
    const grid = document.getElementById("beds-grid");
    const emptyState = document.getElementById("beds-empty-state");
    const countBadge = document.getElementById("beds-count");

    countBadge.textContent = `${list.length} Bed${list.length === 1 ? "" : "s"}`;

    if (!list.length) {
      grid.hidden = true;
      emptyState.hidden = false;
      grid.innerHTML = "";
      return;
    }

    grid.hidden = false;
    emptyState.hidden = true;

    grid.innerHTML = list
      .map((bed) => {
        const id = bed._id || bed.bedNumber;
        const status = bed.status || "Available";
        return `
          <article class="bed-card" data-status="${API.escapeHtml(status)}">
            <div class="bed-card-top">
              <span class="bed-number mono">${API.escapeHtml(bed.bedNumber)}</span>
              <span class="badge ${statusBadgeClass(status)}">${API.escapeHtml(status)}</span>
            </div>
            <div class="bed-meta">
              <span><strong>Department:</strong> ${API.escapeHtml(bed.department)}</span>
              <span><strong>Ward:</strong> ${API.escapeHtml(bed.ward)}</span>
              <span><strong>Type:</strong> ${API.escapeHtml(bed.bedType)}</span>
              ${
                bed.maintenanceNote
                  ? `<span><strong>Note:</strong> ${API.escapeHtml(bed.maintenanceNote)}</span>`
                  : ""
              }
            </div>
            <div class="bed-actions">
              <button type="button" class="btn btn-outline btn-sm" data-edit-bed="${API.escapeHtml(id)}">Update Status</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function applyFilters() {
    const dept = document.getElementById("bed-dept-filter")?.value || "";
    const type = document.getElementById("bed-type-filter")?.value || "";

    const filtered = allBeds.filter((bed) => {
      const matchStatus = !selectedStatus || bed.status === selectedStatus;
      const matchDept = !dept || bed.department === dept;
      const matchType = !type || bed.bedType === type;
      return matchStatus && matchDept && matchType;
    });

    renderBeds(filtered);
  }

  async function loadBeds() {
    setNotice("");
    try {
      const result = await API.endpoints.beds.list();
      allBeds = result.beds || result.data || [];
      applyFilters();
    } catch (err) {
      allBeds = [];
      renderBeds([]);
      setNotice(err.message, err.isNetworkError ? "warning" : "error");
    }
  }

  function openBedModal(bed = null) {
    const form = document.getElementById("bed-form");
    form.reset();

    document.getElementById("bed-record-id").value = bed?._id || "";
    document.getElementById("bed-number").value = bed?.bedNumber || "";
    document.getElementById("bed-department").value = bed?.department || "";
    document.getElementById("bed-ward").value = bed?.ward || "";
    document.getElementById("bed-type").value = bed?.bedType || "";
    document.getElementById("bed-status").value = bed?.status || "Available";
    document.getElementById("bed-maintenance").value =
      bed?.maintenanceNote || "";

    document.getElementById("bed-modal-title").textContent = bed
      ? `Update Bed ${bed.bedNumber}`
      : "Register Hospital Bed";

    API.openModal("bed-modal");
  }

  async function handleSaveBed(event) {
    event.preventDefault();
    const recordId = document.getElementById("bed-record-id").value;
    const payload = {
      bedNumber: document.getElementById("bed-number").value.trim(),
      department: document.getElementById("bed-department").value,
      ward: document.getElementById("bed-ward").value.trim(),
      bedType: document.getElementById("bed-type").value,
      status: document.getElementById("bed-status").value,
      maintenanceNote: document.getElementById("bed-maintenance").value.trim(),
    };

    if (
      !payload.bedNumber ||
      !payload.department ||
      !payload.ward ||
      !payload.bedType
    ) {
      API.showToast("Please complete all required bed details.", "error");
      return;
    }

    const saveBtn = document.getElementById("bed-save-btn");
    saveBtn.disabled = true;

    try {
      if (recordId) {
        await API.endpoints.beds.update(recordId, payload);
        API.showToast("Bed status updated.", "success");
      } else {
        await API.endpoints.beds.create(payload);
        API.showToast("Hospital bed registered.", "success");
      }
      API.closeModal("bed-modal");
      loadBeds();
    } catch (err) {
      API.showToast(err.message, "error");
    } finally {
      saveBtn.disabled = false;
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    document
      .getElementById("open-add-bed-btn")
      ?.addEventListener("click", () => openBedModal());

    document.querySelectorAll("[data-bed-status]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedStatus = btn.getAttribute("data-bed-status") || "";
        document.querySelectorAll("[data-bed-status]").forEach((chip) => {
          chip.classList.toggle("active", chip === btn);
        });
        applyFilters();
      });
    });

    document
      .getElementById("bed-dept-filter")
      ?.addEventListener("change", applyFilters);

    document
      .getElementById("bed-type-filter")
      ?.addEventListener("change", applyFilters);

    document
      .getElementById("bed-form")
      ?.addEventListener("submit", handleSaveBed);

    document
      .getElementById("beds-grid")
      ?.addEventListener("click", (event) => {
        const editId = event.target.getAttribute("data-edit-bed");
        if (editId) {
          const bed = allBeds.find((b) => (b._id || b.bedNumber) === editId);
          if (bed) openBedModal(bed);
        }
      });

    loadBeds();
  });
})(window);
