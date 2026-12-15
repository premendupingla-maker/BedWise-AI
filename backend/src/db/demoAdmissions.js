import { Bed, Counter, Patient, getNextSequence } from '../models/index.js';

export const DEMO_ADMISSION_NOTE =
  'DEMO DATA ONLY: synthetic example, not a real patient or admission.';

const firstNames = [
  'Kumal',
  'Samal',
  'Prakush',
  'Rahul',
  'Payel',
  'Lakshmi',
  'Sagata',
  'Debesmita',
  'Arjun',
  'Mina',
];

const lastNames = [
  'Das', 'Sen', 'Roy', 'Patel', 'Sharma', 'Khan', 'Bose', 'Dutta', 'Nair', 'Rao',
  'Ghosh', 'Paul', 'Saha', 'Mitra', 'Jain', 'Mehta', 'Ali', 'Kapoor', 'Banerjee', 'Iyer',
];

const problems = [
  'Fever',
  'Respiratory infection',
  'Chest discomfort',
  'Dehydration',
  'Abdominal pain',
  'Fracture observation',
  'Asthma symptoms',
  'Pneumonia observation',
  'Post-operative observation',
  'Migraine',
  'Wound care',
  'High blood pressure observation',
  'Gastrointestinal symptoms',
  'Back pain',
  'Diabetes observation',
  'Allergic reaction observation',
  'Weakness and fatigue',
  'Kidney stone observation',
  'Anemia observation',
  'Infection monitoring',
];

const bedGroups = [
  { category: 'General', start: 1, count: 80, careReq: ['General nursing'] },
  { category: 'ICU', start: 201, count: 20, careReq: ['Intensive monitoring'] },
  { category: 'Oxygen', start: 251, count: 60, careReq: ['Oxygen therapy'] },
  { category: 'Cardiac', start: 401, count: 40, careReq: ['Cardiac monitoring'] },
];

export function buildDemoAdmissions() {
  return bedGroups.flatMap(({ category, start, count, careReq }, groupIndex) =>
    Array.from({ length: count }, (_, offset) => {
      const index = bedGroups
        .slice(0, groupIndex)
        .reduce((total, group) => total + group.count, 0) + offset;
      const firstName = firstNames[index % firstNames.length];
      const lastName = lastNames[Math.floor(index / firstNames.length) % lastNames.length];
      const condition = index % 10 === 0 ? 'Critical' : index % 3 === 0 ? 'Medium' : 'Simple';

      return {
        bedNo: start + offset,
        category,
        name: `${firstName} ${lastName}`,
        age: 18 + (index % 63),
        gender: index % 2 === 0 ? 'Female' : 'Male',
        problem: problems[index % problems.length],
        condition,
        careReq,
      };
    })
  );
}

export async function seedDemoAdmissions() {
  const admissions = buildDemoAdmissions();
  const existingDemoPatients = await Patient.collection
    .find({ notes: DEMO_ADMISSION_NOTE }, { projection: { bed: 1 } })
    .toArray();
  const seededBeds = new Set(existingDemoPatients.map((patient) => patient.bed));
  const existingPatientIds = await Patient.find({ id: /^P-\d+$/ }).select('id').lean();
  const highestPatientId = existingPatientIds.reduce(
    (highest, patient) => Math.max(highest, Number(patient.id.slice(2)) || 0),
    0
  );
  await Counter.updateOne({ _id: 'patient' }, { $max: { seq: highestPatientId } }, { upsert: true });

  const createdByCategory = {};
  let created = 0;
  let skipped = 0;

  for (const admission of admissions) {
    if (seededBeds.has(admission.bedNo)) {
      skipped += 1;
      continue;
    }

    const bed = await Bed.findOne({
      no: admission.bedNo,
      category: admission.category,
      status: 'Available',
      patientRef: null,
      patientId: null,
    });
    if (!bed) {
      skipped += 1;
      continue;
    }

    const id = `P-${await getNextSequence('patient')}`;
    const patient = new Patient({
      patientId: `DEMO-${id}`,
      id,
      type: 'admitted',
      bed: bed.no,
      bedRef: bed._id,
      name: admission.name,
      age: admission.age,
      gender: admission.gender,
      problem: admission.problem,
      condition: admission.condition,
      notes: DEMO_ADMISSION_NOTE,
      careReq: admission.careReq,
    });

    await patient.save();
    const updatedBed = await Bed.updateOne(
      {
        _id: bed._id,
        status: 'Available',
        patientRef: null,
        patientId: null,
      },
      {
        $set: { status: 'Occupied', patientRef: patient._id, patientId: patient.id },
      }
    );

    if (!updatedBed.modifiedCount) {
      await Patient.deleteOne({ _id: patient._id });
      skipped += 1;
      continue;
    }

    created += 1;
    createdByCategory[admission.category] = (createdByCategory[admission.category] || 0) + 1;
  }

  return { created, skipped, createdByCategory };
}