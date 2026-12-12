const mongoose = require("mongoose");

const VALID_GENDERS = ["Female", "Male", "Other"];

const patientSchema = new mongoose.Schema(
  {
    patientId: {
      type: String,
      required: [true, "Patient ID is required."],
      unique: true,
      trim: true,
      uppercase: true,
      minlength: [2, "Patient ID must be at least 2 characters."],
      maxlength: [40, "Patient ID cannot exceed 40 characters."],
    },
    fullName: {
      type: String,
      required: [true, "Patient full name is required."],
      trim: true,
      minlength: [2, "Full name must be at least 2 characters."],
      maxlength: [120, "Full name cannot exceed 120 characters."],
    },
    age: {
      type: Number,
      required: [true, "Age is required."],
      min: [0, "Age cannot be negative."],
      max: [130, "Age cannot exceed 130."],
    },
    gender: {
      type: String,
      required: [true, "Gender is required."],
      enum: {
        values: VALID_GENDERS,
        message: "Gender must be Female, Male, or Other.",
      },
    },
    contactInfo: {
      type: String,
      required: [true, "Contact information is required."],
      trim: true,
      minlength: [3, "Contact information must be at least 3 characters."],
      maxlength: [160, "Contact information cannot exceed 160 characters."],
    },
    medicalInfo: {
      type: String,
      trim: true,
      maxlength: [2000, "Medical information cannot exceed 2000 characters."],
      default: "",
    },
    observations: {
      type: String,
      trim: true,
      maxlength: [2000, "Observations cannot exceed 2000 characters."],
      default: "",
    },
    registeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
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

const Patient = mongoose.model("Patient", patientSchema);

module.exports = {
  Patient,
  VALID_GENDERS,
};
