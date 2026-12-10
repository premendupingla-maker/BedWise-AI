/**
 * BedWise AI — Dashboard Analytics, Role Perspective & Clinical Queue Controller
 */
(function (global) {
  "use strict";

  const API = global.BedWiseAPI;
  let occupancyChartInstance = null;

  function setNotice(message, type = "info") {
    const box = document.getElementById("dashboard-notice");
    if (!box) return;
    if (!message) {
      box.hidden = true;
      return;
    }
    box.className = `alert alert-${type}`;
    box.textContent = message;
    box.hidden = false;
  }

  function setDashboardView(view) {
    const adminSection = document.getElementById("admin-view-section");
    const clinicalSection = document.getElementById("clinical-view-section");
    const tabs = document.querySelectorAll("[data-dashboard-view]");

    tabs.forEach((tab) => {
      const active = tab.getAttribute("data-dashboard-view") === view;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    if (adminSection && clinicalSection) {
      adminSection.hidden = view !== "admin";
      clinicalSection.hidden = view !== "clinical";
    }
  }

  function renderKpis(stats) {
    const total = stats.totalBeds ?? 0;
    const available = stats.availableBeds ?? 0;
    const occupied = stats.occupiedBeds ?? 0;
    const reservedOrMaint =
      (stats.reservedBeds ?? 0) + (stats.maintenanceBeds ?? 0);
    const admitted = stats.admittedPatients ?? 0;
    const pending = stats.pendingAdmissions ?? 0;
    const critical = stats.criticalQueue ?? 0;
    const rate = total > 0 ? Math.round((occupied / total) * 100) : 0;

    document.getElementById("kpi-total-beds").textContent = String(total);
    document.getElementById("kpi-available-beds").textContent = String(available);
    document.getElementById("kpi-occupied-beds").textContent = String(occupied);
    document.getElementById("kpi-reserved-beds").textContent = String(reservedOrMaint);
    document.getElementById("kpi-admitted-patients").textContent = String(admitted);
    document.getElementById("kpi-pending-admissions").textContent = String(pending);
    document.getElementById("kpi-occupancy-rate").textContent = `${rate}%`;
    document.getElementById("kpi-critical-queue").textContent = String(critical);
  }

  function renderOccupancyChart(stats) {
    const canvas = document.getElementById("occupancy-chart");
    const emptyState = document.getElementById("chart-empty-state");
    if (!canvas || !emptyState) return;

    const total =
      (stats.availableBeds ?? 0) +
      (stats.occupiedBeds ?? 0) +
      (stats.reservedBeds ?? 0) +
      (stats.maintenanceBeds ?? 0);

    if (total === 0 || typeof global.Chart === "undefined") {
      canvas.hidden = true;
      emptyState.hidden = false;
      return;
    }

    canvas.hidden = false;
    emptyState.hidden = true;

    if (occupancyChartInstance) {
      occupancyChartInstance.destroy();
    }

    occupancyChartInstance = new global.Chart(canvas, {
      type: "doughnut",
      data: {
        labels: ["Available", "Occupied", "Reserved", "Maintenance"],
        datasets: [
          {
            data: [
              stats.availableBeds ?? 0,
              stats.occupiedBeds ?? 0,
              stats.reservedBeds ?? 0,
              stats.maintenanceBeds ?? 0,
            ],
            backgroundColor: ["#16A34A", "#DC2626", "#D97706", "#64748B"],
            borderWidth: 2,
            borderColor: "#FFFFFF",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom" },
        },
      },
    });
  }

  function renderClinicalQueue(items) {
    const container = document.getElementById("clinical-queue-container");
    if (!container) return;

    if (!items || items.length === 0) {
      container.className = "empty-state";
      container.innerHTML = `
        <h3>No Pending Clinical Approvals</h3>
        <p>Incoming patient assessments awaiting doctor approval or manual override will display here once connected to the backend.</p>
      `;
      return;
    }

    container.className = "table-wrap";
    const rows = items
      .map(
        (adm) => `
      <tr>
        <td class="mono">${API.escapeHtml(adm.admissionId || adm._id)}</td>
        <td>${API.escapeHtml(adm.patientName || adm.patientId)}</td>
        <td><span class="badge badge-${String(adm.priority || "moderate").toLowerCase()}">${API.escapeHtml(adm.priority || "Pending")}</span></td>
        <td>${API.escapeHtml(adm.recommendedBed || "Unassigned")}</td>
        <td><a href="admissions.html" class="btn btn-outline btn-sm">Review</a></td>
      </tr>
    `
      )
      .join("");

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Admission</th>
            <th>Patient</th>
            <th>Priority</th>
            <th>Suggested Bed</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  async function loadDashboard() {
    setNotice("");
    try {
      const [analyticsRes, admissionsRes] = await Promise.all([
        API.endpoints.analytics.overview(),
        API.endpoints.admissions.list("status=Pending"),
      ]);

      const stats = analyticsRes.data || analyticsRes;
      renderKpis(stats);
      renderOccupancyChart(stats);
      renderClinicalQueue(admissionsRes.admissions || admissionsRes.data || []);
    } catch (err) {
      renderClinicalQueue([]);
      setNotice(err.message, err.isNetworkError ? "warning" : "error");
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const params = new URLSearchParams(global.location.search);
    const user = API.getCurrentUser();
    const initialView =
      params.get("view") === "clinical" ||
      (user && (user.role === "Doctor" || user.role === "Nurse"))
        ? "clinical"
        : "admin";

    setDashboardView(initialView);

    document.querySelectorAll("[data-dashboard-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setDashboardView(btn.getAttribute("data-dashboard-view"));
      });
    });

    const refreshBtn = document.getElementById("refresh-dashboard-btn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", loadDashboard);
    }

    loadDashboard();
  });
})(window);
