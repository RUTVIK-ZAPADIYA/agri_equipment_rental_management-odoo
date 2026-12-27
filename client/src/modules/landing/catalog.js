export const photo = (name) => '/agri/' + name + '.webp';

// Same order as the sections on the page, so the highlight moves left to right.
export const navLinks = [
  ['home', 'Home'],
  ['about', 'About Us'],
  ['services', 'Services'],
  ['equipment', 'Equipment'],
  ['how', 'How It Works'],
  ['contact', 'Contact'],
];

/**
 * Presentation for the services held in the ERP, matched by name. The rates
 * here are the initial business rates, used only until the API answers.
 */
export const serviceProfiles = [
  {
    match: /rotavator/i,
    name: 'Tractor + Rotavator',
    image: 'tilling',
    ratePaise: 100000,
    unit: 'Hour',
    description: 'Break up clods and mix crop residue into a fine seedbed.',
    equipment: 'Tractor with rear-mounted rotavator',
    tip: 'Tell us your field size and the number of passes you need.',
  },
  {
    match: /seed drill/i,
    name: 'Seed Drill',
    image: 'seed-drill',
    ratePaise: 90000,
    unit: 'Hour',
    description: 'Sow in even rows with controlled seed spacing and depth.',
    equipment: 'Tractor-drawn multi-row seed drill',
    tip: 'Include your crop, seed type and preferred row spacing.',
  },
  {
    match: /combine/i,
    name: 'Combine Harvester',
    image: 'harvester',
    ratePaise: 400000,
    unit: 'Hour',
    description:
      'Cut, thresh and clean grain in a single pass across the field.',
    equipment: 'Self-propelled combine with cutting header',
    tip: 'Include the crop, field size and expected harvest date.',
  },
  {
    match: /tools/i,
    name: 'Small Agricultural Tools',
    image: 'tools',
    ratePaise: 1250,
    unit: 'Hour',
    description: 'Rent compact tools for irrigation, spraying and plot care.',
    equipment: 'Battery sprayers, water pumps and hand tools',
    tip: 'Tell us which tools you need and for how many hours.',
  },
];

export const machines = [
  {
    name: 'Tractors',
    category: 'Tractor',
    task: 'Field preparation',
    image: 'tractor',
    description:
      'The power unit for tillage, sowing and haulage. Sent with an operator and the implement your job needs.',
    specs: [
      ['Drive', 'PTO and three-point linkage'],
      ['Lift', 'Hydraulic'],
      ['Used with', 'Rotavator, seed drill, straw reaper'],
    ],
    service: 0,
  },
  {
    name: 'Rotavators',
    category: 'Rotavator',
    task: 'Field preparation',
    image: 'rotavator',
    description:
      'Rotary blades cut and mix the topsoil, leaving a level bed that is ready for seed.',
    specs: [
      ['Mounting', 'Rear, three-point linkage'],
      ['Working part', 'Rotary blades'],
      ['Power', 'Tractor PTO'],
    ],
    service: 0,
  },
  {
    name: 'Seed drills',
    category: 'Seed Drill',
    task: 'Sowing',
    image: 'seed-drill',
    description:
      'Places seed at an even depth and covers it in the same pass, across several rows at once.',
    specs: [
      ['Layout', 'Multi-row coulters'],
      ['Feed', 'Seed hopper with tubes'],
      ['Power', 'Tractor drawn'],
    ],
    service: 1,
  },
  {
    name: 'Combine harvesters',
    category: 'Combine Harvester',
    task: 'Harvesting',
    image: 'harvester',
    description:
      'Cuts, threshes and cleans standing grain, so the crop leaves the field ready to haul.',
    specs: [
      ['Front', 'Cutting header with reel'],
      ['Process', 'Threshing and grain separation'],
      ['Drive', 'Self-propelled'],
    ],
    service: 2,
  },
  {
    name: 'Straw reapers',
    category: 'Straw Reaper',
    task: 'Harvesting',
    image: 'reaper',
    description:
      'Follows the combine to gather and chop the straw left behind, saving it for fodder.',
    specs: [
      ['Process', 'Collects and chops straw'],
      ['Best after', 'Combine harvesting'],
      ['Power', 'Tractor drawn'],
    ],
  },
  {
    name: 'Battery sprayers',
    category: 'Battery Sprayer',
    task: 'Crop care',
    image: 'sprayer',
    description:
      'A quiet backpack sprayer for even coverage on small plots and along field edges.',
    specs: [
      ['Carry', 'Backpack tank'],
      ['Power', 'Rechargeable battery pump'],
      ['Includes', 'Hose and spray lance'],
    ],
    service: 3,
  },
  {
    name: 'Water pumps',
    category: 'Water Pump',
    task: 'Crop care',
    image: 'pump',
    description:
      'A portable engine pump that moves water from a canal, well or tank to the crop.',
    specs: [
      ['Drive', 'Portable engine'],
      ['Connections', 'Suction and delivery hose'],
      ['Used for', 'Irrigation and drainage'],
    ],
    service: 3,
  },
];

/** Initial business profile. Shown, and labelled, until live totals exist. */
export const initialStats = {
  farmers: 1200,
  villages: 40,
  equipment: 17,
  services: 4,
};

/**
 * Add only feedback the customer has agreed to publish:
 * { quote, name?, village?, photo? }. The section stays hidden while empty.
 */
export const testimonials = [];

export const business = {
  email: import.meta.env.VITE_BUSINESS_EMAIL,
  phone: import.meta.env.VITE_BUSINESS_PHONE,
  location: import.meta.env.VITE_BUSINESS_LOCATION,
  social: import.meta.env.VITE_BUSINESS_SOCIAL,
};

export const rupees = (paise) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
