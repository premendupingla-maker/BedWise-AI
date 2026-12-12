const mongoose = require("mongoose");
const {
  Bed,
  VALID_DEPARTMENTS,
  VALID_BED_TYPES,
  VALID_BED_STATUSES,
} = require("../models/Bed");
const { AppError } = require("../middleware/errorMiddleware");

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function findBedByIdOrNumber(idOrNumber) {
  if (mongoose.isValidObjectId(idOrNumber)) {
    const byId = await Bed.findById(idOrNumber);
    if (byId) return byId;
  }
  return Bed.findOne({ bedNumber: String(idOrNumber).trim().toUpperCase() });
}

function buildFilterQuery(query = {}) {
  const filter = {};

  if (query.status) {
    if (!VALID_BED_STATUSES.includes(query.status)) {
      throw new AppError(400, "Invalid bed status filter.");
    }
    filter.status = query.status;
  }

  if (query.department) {
    if (!VALID_DEPARTMENTS.includes(query.department)) {
      throw new AppError(400, "Invalid department filter.");
    }
    filter.department = query.department;
  }

  if (query.bedType) {
    if (!VALID_BED_TYPES.includes(query.bedType)) {
      throw new AppError(400, "Invalid bed type filter.");
    }
    filter.bedType = query.bedType;
  }

  if (query.ward) {
    filter.ward = new RegExp(escapeRegex(query.ward.trim()), "i");
  }

  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search.trim()), "i");
    filter.$or = [{ bedNumber: pattern }, { ward: pattern }];
  }

  return filter;
}

/**
 * GET /api/beds
 * Retrieve hospital beds with optional filtering and status summary counts.
 */
async function listBeds(req, res, next) {
  try {
    const filter = buildFilterQuery(req.query);
    const [beds, summaryAgg] = await Promise.all([
      Bed.find(filter).sort({ bedNumber: 1 }),
      Bed.aggregate([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const summary = {
      total: 0,
      available: 0,
      occupied: 0,
      reserved: 0,
      maintenance: 0,
    };

    for (const row of summaryAgg) {
      summary.total += row.count;
      if (row._id === "Available") summary.available = row.count;
      else if (row._id === "Occupied") summary.occupied = row.count;
      else if (row._id === "Reserved") summary.reserved = row.count;
      else if (row._id === "Maintenance") summary.maintenance = row.count;
    }

    res.status(200).json({
      success: true,
      count: beds.length,
      summary,
      beds,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/beds/available
 * Retrieve only beds currently marked as Available.
 */
async function listAvailableBeds(req, res, next) {
  try {
    const filter = buildFilterQuery({
      ...req.query,
      status: "Available",
    });
    const beds = await Bed.find(filter).sort({ bedNumber: 1 });

    res.status(200).json({
      success: true,
      count: beds.length,
      beds,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/beds/:id
 * Retrieve a single bed by MongoDB _id or bedNumber.
 */
async function getBedById(req, res, next) {
  try {
    const bed = await findBedByIdOrNumber(req.params.id);
    if (!bed) {
      throw new AppError(404, "Hospital bed not found.");
    }

    res.status(200).json({
      success: true,
      bed,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/beds
 * Register a new hospital bed.
 */
async function createBed(req, res, next) {
  try {
    const bedNumber =
      typeof req.body?.bedNumber === "string"
        ? req.body.bedNumber.trim().toUpperCase()
        : "";
    const department =
      typeof req.body?.department === "string"
        ? req.body.department.trim()
        : "";
    const ward =
      typeof req.body?.ward === "string" ? req.body.ward.trim() : "";
    const bedType =
      typeof req.body?.bedType === "string" ? req.body.bedType.trim() : "";
    const status =
      typeof req.body?.status === "string"
        ? req.body.status.trim()
        : "Available";
    const maintenanceNote =
      typeof req.body?.maintenanceNote === "string"
        ? req.body.maintenanceNote.trim()
        : "";

    if (!bedNumber || bedNumber.length < 2) {
      throw new AppError(400, "Bed number must be at least 2 characters.");
    }
    if (!VALID_DEPARTMENTS.includes(department)) {
      throw new AppError(400, "Select a valid hospital department.");
    }
    if (!ward || ward.length < 2) {
      throw new AppError(400, "Ward name must be at least 2 characters.");
    }
    if (!VALID_BED_TYPES.includes(bedType)) {
      throw new AppError(400, "Select a valid bed type.");
    }
    if (!VALID_BED_STATUSES.includes(status)) {
      throw new AppError(
        400,
        "Status must be Available, Occupied, Reserved, or Maintenance."
      );
    }

    const existing = await Bed.findOne({ bedNumber });
    if (existing) {
      throw new AppError(409, `Bed ${bedNumber} already exists.`);
    }

    const bed = await Bed.create({
      bedNumber,
      department,
      ward,
      bedType,
      status,
      maintenanceNote,
      updatedBy: req.user._id,
    });

    res.status(201).json({
      success: true,
      message: "Hospital bed registered successfully.",
      bed,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/beds/:id
 * Update hospital bed metadata, availability status, or maintenance details.
 */
async function updateBed(req, res, next) {
  try {
    const bed = await findBedByIdOrNumber(req.params.id);
    if (!bed) {
      throw new AppError(404, "Hospital bed not found.");
    }

    const nextBedNumber =
      req.body?.bedNumber !== undefined
        ? String(req.body.bedNumber).trim().toUpperCase()
        : bed.bedNumber;
    const nextDepartment =
      req.body?.department !== undefined
        ? String(req.body.department).trim()
        : bed.department;
    const nextWard =
      req.body?.ward !== undefined ? String(req.body.ward).trim() : bed.ward;
    const nextBedType =
      req.body?.bedType !== undefined
        ? String(req.body.bedType).trim()
        : bed.bedType;
    const nextStatus =
      req.body?.status !== undefined
        ? String(req.body.status).trim()
        : bed.status;
    const nextMaintenanceNote =
      req.body?.maintenanceNote !== undefined
        ? String(req.body.maintenanceNote).trim()
        : bed.maintenanceNote;

    if (!nextBedNumber || nextBedNumber.length < 2) {
      throw new AppError(400, "Bed number must be at least 2 characters.");
    }
    if (!VALID_DEPARTMENTS.includes(nextDepartment)) {
      throw new AppError(400, "Select a valid hospital department.");
    }
    if (!nextWard || nextWard.length < 2) {
      throw new AppError(400, "Ward name must be at least 2 characters.");
    }
    if (!VALID_BED_TYPES.includes(nextBedType)) {
      throw new AppError(400, "Select a valid bed type.");
    }
    if (!VALID_BED_STATUSES.includes(nextStatus)) {
      throw new AppError(
        400,
        "Status must be Available, Occupied, Reserved, or Maintenance."
      );
    }

    if (bed.currentAdmissionId && nextStatus === "Available") {
      throw new AppError(
        409,
        "Cannot mark an actively assigned bed as Available before discharging the admission."
      );
    }

    if (nextBedNumber !== bed.bedNumber) {
      const duplicate = await Bed.findOne({
        bedNumber: nextBedNumber,
        _id: { $ne: bed._id },
      });
      if (duplicate) {
        throw new AppError(409, `Bed ${nextBedNumber} already exists.`);
      }
    }

    bed.bedNumber = nextBedNumber;
    bed.department = nextDepartment;
    bed.ward = nextWard;
    bed.bedType = nextBedType;
    bed.status = nextStatus;
    bed.maintenanceNote = nextMaintenanceNote;
    bed.updatedBy = req.user._id;

    await bed.save();

    res.status(200).json({
      success: true,
      message: "Hospital bed updated successfully.",
      bed,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listBeds,
  listAvailableBeds,
  getBedById,
  createBed,
  updateBed,
};
