const mongoose = require("mongoose");

const VALID_DEPARTMENTS = [
  "Emergency",
  "ICU",
  "General Medicine",
  "Surgery",
  "Pediatrics",
  "Cardiology",
];

const VALID_BED_TYPES = ["General Ward", "ICU", "Emergency", "Isolation"];

const VALID_BED_STATUSES = [
  "Available",
  "Occupied",
  "Reserved",
  "Maintenance",
];

const bedSchema = new mongoose.Schema(
  {
    bedNumber: {
      type: String,
      required: [true, "Bed number is required."],
      unique: true,
      trim: true,
      uppercase: true,
      minlength: [2, "Bed number must be at least 2 characters."],
      maxlength: [30, "Bed number cannot exceed 30 characters."],
    },
    department: {
      type: String,
      required: [true, "Hospital department is required."],
      enum: {
        values: VALID_DEPARTMENTS,
        message: "Invalid hospital department.",
      },
    },
    ward: {
      type: String,
      required: [true, "Ward name is required."],
      trim: true,
      minlength: [2, "Ward must be at least 2 characters."],
      maxlength: [100, "Ward cannot exceed 100 characters."],
    },
    bedType: {
      type: String,
      required: [true, "Bed type is required."],
      enum: {
        values: VALID_BED_TYPES,
        message: "Invalid bed type.",
      },
    },
    status: {
      type: String,
      required: [true, "Availability status is required."],
      enum: {
        values: VALID_BED_STATUSES,
        message:
          "Status must be Available, Occupied, Reserved, or Maintenance.",
      },
      default: "Available",
    },
    maintenanceStatus: {
      type: Boolean,
      default: false,
    },
    maintenanceNote: {
      type: String,
      trim: true,
      maxlength: [240, "Maintenance note cannot exceed 240 characters."],
      default: "",
    },
    currentAdmissionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admission",
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

bedSchema.pre("validate", function syncMaintenanceFlag(next) {
  this.maintenanceStatus = this.status === "Maintenance";
  next();
});

const Bed = mongoose.model("Bed", bedSchema);

module.exports = {
  Bed,
  VALID_DEPARTMENTS,
  VALID_BED_TYPES,
  VALID_BED_STATUSES,
};
