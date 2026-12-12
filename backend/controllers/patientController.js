const mongoose = require("mongoose");
const { Patient, VALID_GENDERS } = require("../models/Patient");
const { AppError } = require("../middleware/errorMiddleware");

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function findPatientByIdOrCode(idOrCode) {
  if (mongoose.isValidObjectId(idOrCode)) {
    const byId = await Patient.findById(idOrCode);
    if (byId) return byId;
  }
  return Patient.findOne({ patientId: String(idOrCode).trim().toUpperCase() });
}

function validateAge(rawAge) {
  const num = Number(rawAge);
  if (!Number.isFinite(num) || num < 0 || num > 130) {
    throw new AppError(400, "Age must be a valid number between 0 and 130.");
  }
  return num;
}

/**
 * POST /api/patients
 * Register a new patient record.
 */
async function createPatient(req, res, next) {
  try {
    const patientId =
      typeof req.body?.patientId === "string"
        ? req.body.patientId.trim().toUpperCase()
        : "";
    const fullName =
      typeof req.body?.fullName === "string" ? req.body.fullName.trim() : "";
    const gender =
      typeof req.body?.gender === "string" ? req.body.gender.trim() : "";
    const contactInfo =
      typeof req.body?.contactInfo === "string"
        ? req.body.contactInfo.trim()
        : "";
    const medicalInfo =
      typeof req.body?.medicalInfo === "string"
        ? req.body.medicalInfo.trim()
        : "";
    const observations =
      typeof req.body?.observations === "string"
        ? req.body.observations.trim()
        : "";

    if (patientId.length < 2 || patientId.length > 40) {
      throw new AppError(400, "Patient ID must be between 2 and 40 characters.");
    }
    if (fullName.length < 2 || fullName.length > 120) {
      throw new AppError(400, "Full name must be between 2 and 120 characters.");
    }
    if (req.body?.age === undefined || req.body?.age === null || req.body?.age === "") {
      throw new AppError(400, "Age is required.");
    }
    const age = validateAge(req.body.age);

    if (!VALID_GENDERS.includes(gender)) {
      throw new AppError(400, "Gender must be Female, Male, or Other.");
    }
    if (contactInfo.length < 3 || contactInfo.length > 160) {
      throw new AppError(
        400,
        "Contact information must be between 3 and 160 characters."
      );
    }

    const existing = await Patient.findOne({ patientId });
    if (existing) {
      throw new AppError(409, `Patient ID ${patientId} already exists.`);
    }

    const patient = await Patient.create({
      patientId,
      fullName,
      age,
      gender,
      contactInfo,
      medicalInfo,
      observations,
      registeredBy: req.user._id,
      updatedBy: req.user._id,
    });

    res.status(201).json({
      success: true,
      message: "Patient registered successfully.",
      patient,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/patients
 * Retrieve patient records with optional search and gender filters.
 */
async function listPatients(req, res, next) {
  try {
    const filter = {};

    if (req.query.gender) {
      if (!VALID_GENDERS.includes(req.query.gender)) {
        throw new AppError(400, "Invalid gender filter.");
      }
      filter.gender = req.query.gender;
    }

    if (req.query.search) {
      const pattern = new RegExp(escapeRegex(req.query.search.trim()), "i");
      filter.$or = [{ patientId: pattern }, { fullName: pattern }];
    }

    const patients = await Patient.find(filter).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: patients.length,
      patients,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/patients/:id
 * Retrieve a single patient by MongoDB _id or patientId.
 */
async function getPatientById(req, res, next) {
  try {
    const patient = await findPatientByIdOrCode(req.params.id);
    if (!patient) {
      throw new AppError(404, "Patient record not found.");
    }

    res.status(200).json({
      success: true,
      patient,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/patients/:id
 * Update patient demographics or clinical observations.
 */
async function updatePatient(req, res, next) {
  try {
    const patient = await findPatientByIdOrCode(req.params.id);
    if (!patient) {
      throw new AppError(404, "Patient record not found.");
    }

    const nextPatientId =
      req.body?.patientId !== undefined
        ? String(req.body.patientId).trim().toUpperCase()
        : patient.patientId;
    const nextFullName =
      req.body?.fullName !== undefined
        ? String(req.body.fullName).trim()
        : patient.fullName;
    const nextAge =
      req.body?.age !== undefined ? validateAge(req.body.age) : patient.age;
    const nextGender =
      req.body?.gender !== undefined
        ? String(req.body.gender).trim()
        : patient.gender;
    const nextContact =
      req.body?.contactInfo !== undefined
        ? String(req.body.contactInfo).trim()
        : patient.contactInfo;
    const nextMedicalInfo =
      req.body?.medicalInfo !== undefined
        ? String(req.body.medicalInfo).trim()
        : patient.medicalInfo;
    const nextObservations =
      req.body?.observations !== undefined
        ? String(req.body.observations).trim()
        : patient.observations;

    if (nextPatientId.length < 2 || nextPatientId.length > 40) {
      throw new AppError(400, "Patient ID must be between 2 and 40 characters.");
    }
    if (nextFullName.length < 2 || nextFullName.length > 120) {
      throw new AppError(400, "Full name must be between 2 and 120 characters.");
    }
    if (!VALID_GENDERS.includes(nextGender)) {
      throw new AppError(400, "Gender must be Female, Male, or Other.");
    }
    if (nextContact.length < 3 || nextContact.length > 160) {
      throw new AppError(
        400,
        "Contact information must be between 3 and 160 characters."
      );
    }

    if (nextPatientId !== patient.patientId) {
      const duplicate = await Patient.findOne({
        patientId: nextPatientId,
        _id: { $ne: patient._id },
      });
      if (duplicate) {
        throw new AppError(409, `Patient ID ${nextPatientId} already exists.`);
      }
    }

    patient.patientId = nextPatientId;
    patient.fullName = nextFullName;
    patient.age = nextAge;
    patient.gender = nextGender;
    patient.contactInfo = nextContact;
    patient.medicalInfo = nextMedicalInfo;
    patient.observations = nextObservations;
    patient.updatedBy = req.user._id;

    await patient.save();

    res.status(200).json({
      success: true,
      message: "Patient record updated successfully.",
      patient,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/patients/:id
 * Remove a patient record (restricted to Admin).
 */
async function deletePatient(req, res, next) {
  try {
    const patient = await findPatientByIdOrCode(req.params.id);
    if (!patient) {
      throw new AppError(404, "Patient record not found.");
    }

    await patient.deleteOne();

    res.status(200).json({
      success: true,
      message: "Patient record deleted successfully.",
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createPatient,
  listPatients,
  getPatientById,
  updatePatient,
  deletePatient,
};
