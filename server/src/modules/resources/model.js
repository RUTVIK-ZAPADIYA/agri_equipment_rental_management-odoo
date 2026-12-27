import * as models from '../../models/index.js';
export const definitions = {
  villages: {
    model: models.Village,
    search: ['name', 'district', 'state'],
    populate: [],
  },
  farmers: {
    model: models.Farmer,
    search: ['name', 'phone', 'email', 'groupName'],
    populate: ['village'],
  },
  fields: {
    model: models.Field,
    search: ['identifier', 'location'],
    populate: ['farmer', 'village'],
  },
  equipment: {
    model: models.Equipment,
    search: ['name', 'code', 'registrationNumber'],
    populate: ['category'],
  },
  'rental-services': {
    model: models.RentalService,
    search: ['name', 'description'],
    populate: ['categories'],
  },
  users: {
    model: models.User,
    search: ['name', 'email'],
    populate: [{ path: 'farmer', select: 'name phone' }],
  },
};
