export const CARE_OPTIONS = ['Intensive monitoring', 'Ventilator support', 'Oxygen therapy', 'Cardiac monitoring', 'General nursing'];

export const CATEGORIES = {
  ICU: { label: 'ICU', features: [...CARE_OPTIONS] },
  General: { label: 'General / Normal', features: ['General nursing'] },
  Oxygen: { label: 'Oxygen Support', features: ['Oxygen therapy', 'General nursing'] },
  Cardiac: { label: 'Cardiac Support', features: ['Cardiac monitoring', 'General nursing'] },
};

export const BED_STATUSES = ['Available', 'Occupied', 'Reserved', 'Maintenance', 'Retired'];
