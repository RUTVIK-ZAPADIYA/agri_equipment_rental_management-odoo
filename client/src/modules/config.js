import { money, date } from '../utils/format';
export const modules = {
  farmers: {
    title: 'Farmers', singular: 'farmer', description: 'Your farming community, connected in one place.',
    columns: [['name', 'Farmer'], ['phone', 'Contact'], ['village.name', 'Village'], ['createdAt', 'Registered', date]],
    fields: [{ key: 'name', label: 'Full name', required: true }, { key: 'phone', label: 'Phone number', required: true, type: 'tel' }, { key: 'alternatePhone', label: 'Alternate phone', type: 'tel' }, { key: 'email', label: 'Email address', type: 'email' }, { key: 'village', label: 'Village', required: true, reference: 'villages' }, { key: 'address', label: 'Address' }, { key: 'notes', label: 'Notes', type: 'textarea' }],
  },
  villages: {
    title: 'Villages', singular: 'village', description: 'Organize your service area and local measurements.',
    columns: [['name', 'Village'], ['district', 'District'], ['state', 'State'], ['distanceKm', 'Travel distance', (v) => `${v} km`], ['acresPerBigha', 'Acres / bigha']],
    fields: [{ key: 'name', label: 'Village name', required: true }, { key: 'district', label: 'District', required: true }, { key: 'state', label: 'State', required: true }, { key: 'distanceKm', label: 'Distance from base (km)', type: 'number', default: 0 }, { key: 'acresPerBigha', label: 'Local acres per bigha', type: 'number', hint: 'Optional. Use the conversion applicable to this village.' }, { key: 'notes', label: 'Notes', type: 'textarea' }],
  },
  fields: {
    title: 'Fields', singular: 'field', description: 'Know every plot, its owner, and its service history.',
    columns: [['identifier', 'Field ID'], ['farmer.name', 'Farmer'], ['village.name', 'Village'], ['areaAcres', 'Area', (v) => `${v} acres`], ['soilType', 'Soil type']],
    fields: [{ key: 'identifier', label: 'Field identification', required: true }, { key: 'farmer', label: 'Farmer', reference: 'farmers', required: true }, { key: 'village', label: 'Village', reference: 'villages', required: true }, { key: 'areaAcres', label: 'Area in acres', type: 'number' }, { key: 'areaBigha', label: 'Or area in local bigha', type: 'number', hint: 'Enter one area only. Bigha uses the selected village’s conversion.' }, { key: 'location', label: 'Location / landmark' }, { key: 'soilType', label: 'Soil type' }, { key: 'notes', label: 'Notes', type: 'textarea' }],
  },
  equipment: {
    title: 'Equipment', singular: 'equipment', description: 'A clear view of your fleet, from purchase to fieldwork.',
    columns: [['code', 'Equipment ID'], ['name', 'Equipment'], ['category.name', 'Category'], ['status', 'Status', null, 'badge'], ['engineHours', 'Engine hours'], ['currentLocation', 'Location']],
    fields: [{ key: 'code', label: 'Equipment ID', required: true }, { key: 'name', label: 'Equipment name', required: true }, { key: 'category', label: 'Category', reference: 'equipment-categories', required: true }, { key: 'registrationNumber', label: 'Registration number' }, { key: 'purchaseDate', label: 'Purchase date', type: 'date' }, { key: 'purchaseCostPaise', label: 'Purchase cost (₹)', type: 'money' }, { key: 'status', label: 'Operational status', type: 'select', options: ['Available', 'Reserved', 'In Use', 'Under Maintenance', 'Out of Service'], default: 'Available', required: true }, { key: 'currentLocation', label: 'Current location' }, { key: 'engineHours', label: 'Engine hours', type: 'number', default: 0 }, { key: 'notes', label: 'Notes', type: 'textarea' }],
  },
  'rental-services': {
    title: 'Rental services', singular: 'rental service', description: 'Clear pricing today. Accurate records for every season.',
    columns: [['name', 'Service'], ['unit', 'Billing unit'], ['currentRatePaise', 'Standard rate', money], ['rateVersion', 'Rate version'], ['active', 'Status', (v) => v ? 'Active' : 'Inactive', 'badge']],
    fields: [{ key: 'name', label: 'Service name', required: true }, { key: 'description', label: 'Description', type: 'textarea' }, { key: 'categories', label: 'Equipment categories', reference: 'equipment-categories', type: 'multiselect' }, { key: 'unit', label: 'Billing unit', type: 'select', options: ['Hour', 'Acre', 'Day'], required: true, default: 'Hour' }, { key: 'currentRatePaise', label: 'Standard rate (₹)', type: 'money', required: true }, { key: 'rateReason', label: 'Reason for rate change', hint: 'Required when changing a saved rate or billing unit.' }, { key: 'active', label: 'Service active', type: 'checkbox', default: true }],
  },
  users: {
    title: 'Team members', singular: 'team member', description: 'Give your team the right access to get work done.',
    columns: [['name', 'Team member'], ['email', 'Email'], ['role', 'Role', null, 'badge'], ['active', 'Status', (v) => v ? 'Active' : 'Inactive', 'badge']],
    fields: [{ key: 'name', label: 'Full name', required: true }, { key: 'email', label: 'Email address', type: 'email', required: true }, { key: 'password', label: 'Password', type: 'password', requiredOnCreate: true, hint: '12–72 characters. Leave blank when editing to keep the current password.' }, { key: 'role', label: 'Role', type: 'select', options: ['Owner', 'Manager', 'Staff', 'Operator', 'Mechanic'], required: true, default: 'Staff' }, { key: 'active', label: 'Account active', type: 'checkbox', default: true }],
  },
};
