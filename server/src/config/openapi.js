import { z } from 'zod';
import {
  schemas,
  loginSchema,
  permissionsSchema,
} from '../validators/resources.js';
import { bookingSchema } from '../modules/bookings/service.js';
import {
  verifyOtpSchema,
  resendOtpSchema,
  registerSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '../modules/auth/validation.js';
const body = (schema) => ({
  required: true,
  content: { 'application/json': { schema } },
});
const success = {
  description: 'Successful response. Envelope: { success: true, data: ... }',
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: { success: { type: 'boolean' }, data: {} },
      },
    },
  },
};
const responses = {
  200: success,
  401: { description: 'Authentication required' },
  403: { description: 'Insufficient permission or disallowed Origin' },
  404: { description: 'Record not found' },
  410: {
    description:
      'Verification challenge expired, consumed, invalidated, or unavailable',
  },
  409: {
    description: 'Duplicate record, linked records, or concurrent change',
  },
  422: {
    description: 'Validation failed; error.details contains field errors',
  },
  429: { description: 'Rate limit exceeded' },
  500: { description: 'Internal error; error.requestId identifies request' },
  503: {
    description:
      'Email delivery or another integration is unavailable or unconfigured',
  },
};
const secured = [{ sessionCookie: [] }];
const idParameter = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
};
const jsonSchema = (schema) => {
  const result = z.toJSONSchema(schema, { target: 'openapi-3.0' });
  delete result.$schema;
  return result;
};
const paths = {};
for (const [resource, schema] of Object.entries(schemas)) {
  paths[`/${resource}`] = {
    get: {
      tags: [resource],
      summary: `Search and paginate ${resource}`,
      security: secured,
      parameters: [
        'page',
        'limit',
        'search',
        'village',
        'farmer',
        'category',
        'status',
        'active',
      ].map((name) => ({
        name,
        in: 'query',
        schema: {
          type: ['page', 'limit'].includes(name) ? 'integer' : 'string',
        },
      })),
      responses,
    },
    post: {
      tags: [resource],
      summary: `Create ${resource}`,
      security: secured,
      requestBody: body(jsonSchema(schema)),
      responses: { ...responses, 201: success },
    },
  };
  paths[`/${resource}/{id}`] = {
    parameters: [idParameter],
    get: {
      tags: [resource],
      summary: 'Get record with populated references',
      security: secured,
      responses,
    },
    patch: {
      tags: [resource],
      summary: 'Update record; rate changes require rateReason',
      security: secured,
      requestBody: body(jsonSchema(schema.partial())),
      responses,
    },
    delete: {
      tags: [resource],
      summary: 'Soft deactivate with relationship guards',
      security: secured,
      responses,
    },
  };
  if (resource !== 'users')
    paths[`/${resource}/{id}/history`] = {
      parameters: [idParameter],
      get: {
        tags: [resource],
        summary: 'Read related history (latest 50 records)',
        security: secured,
        responses,
      },
    };
}
Object.assign(paths, {
  '/public/catalog': {
    get: {
      tags: ['public'],
      summary:
        'Public website data: active services and rates, fleet counts by category, villages served and totals. Contains no farmer, booking or cost records.',
      responses: { 200: success, 429: responses[429] },
    },
  },
  '/auth/login': {
    post: {
      tags: ['auth'],
      summary: 'Validate password and email a one-time verification code',
      description:
        'Returns requiresOtp, challengeId, expiresAt and resendAvailableAt. No session is created until verify-otp succeeds. All mutation requests require CLIENT_ORIGIN in the Origin header.',
      requestBody: body(jsonSchema(loginSchema)),
      responses,
    },
  },
  '/auth/me': {
    get: {
      tags: ['auth'],
      summary: 'Current user and role permissions',
      security: secured,
      responses,
    },
  },
  '/auth/register': {
    post: {
      tags: ['auth'],
      summary:
        'Register as a farmer and send an email OTP; no account or session yet',
      requestBody: body(jsonSchema(registerSchema)),
      responses: { ...responses, 202: success },
    },
  },
  '/auth/verify-registration': {
    post: {
      tags: ['auth'],
      summary:
        'Verify the email and create a Farmer account. It opens the farmer portal at once, or waits for the office if the phone number or village needs checking',
      requestBody: body(jsonSchema(verifyOtpSchema)),
      responses: { ...responses, 201: success },
    },
  },
  '/auth/resend-registration-otp': {
    post: {
      tags: ['auth'],
      summary:
        'Resend a registration code after the cooldown and rotate challengeId',
      requestBody: body(jsonSchema(resendOtpSchema)),
      responses,
    },
  },
  '/auth/verify-otp': {
    post: {
      tags: ['auth'],
      summary:
        'Consume the six-digit email OTP and set the HTTP-only session cookie',
      requestBody: body(jsonSchema(verifyOtpSchema)),
      responses,
    },
  },
  '/auth/resend-otp': {
    post: {
      tags: ['auth'],
      summary: 'Send a replacement OTP after the cooldown; rotates challengeId',
      requestBody: body(jsonSchema(resendOtpSchema)),
      responses,
    },
  },
  '/auth/logout': {
    post: {
      tags: ['auth'],
      summary:
        'Revoke all sessions and clear the cookie; safe to retry when already signed out',
      security: secured,
      responses,
    },
  },
  '/dashboard': {
    get: {
      tags: ['dashboard'],
      summary:
        'Live MongoDB statistics, revenue trend, bookings, and audit activity',
      security: secured,
      responses,
    },
  },
  '/equipment-categories': {
    get: {
      tags: ['equipment'],
      summary: 'List equipment categories',
      security: secured,
      responses,
    },
  },
  '/bookings': {
    get: {
      tags: ['bookings'],
      summary: 'Paginated bookings',
      security: secured,
      parameters: ['page', 'limit', 'farmer'].map((name) => ({
        name,
        in: 'query',
        schema: { type: name === 'farmer' ? 'string' : 'integer' },
      })),
      responses,
    },
    post: {
      tags: ['bookings'],
      summary: 'Create booking with immutable agreed pricing snapshot',
      description:
        'Owner/Manager can negotiate group pricing with groupReference and pricingReason. Scheduling and execution belong to Phase 2.',
      security: secured,
      requestBody: body(jsonSchema(bookingSchema)),
      responses: { ...responses, 201: success },
    },
  },
  '/equipment/{id}/image': {
    parameters: [idParameter],
    post: {
      tags: ['equipment'],
      summary: 'Upload image to configured Cloudinary (5 MB maximum)',
      security: secured,
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              required: ['image'],
              properties: { image: { type: 'string', format: 'binary' } },
            },
          },
        },
      },
      responses: {
        ...responses,
        503: { description: 'Cloudinary not configured' },
      },
    },
  },
  '/notifications': {
    get: {
      tags: ['notifications'],
      summary: 'Latest 30 notifications for current user',
      security: secured,
      responses,
    },
  },
  '/notifications/{id}/read': {
    parameters: [idParameter],
    patch: {
      tags: ['notifications'],
      summary: 'Mark own notification read',
      security: secured,
      responses,
    },
  },
});
import { commands, views } from '../modules/operations/routes.js';
import { businessSchema, paymentReport } from '../modules/billing/routes.js';
import { profileSchema } from '../modules/users/profile.js';
import { deviceSchema } from '../modules/automation/push.js';
import { transitionSchema } from '../modules/bookings/lifecycle.js';
import {
  codeSchema,
  linkSchema,
  phoneSchema,
} from '../modules/farmer/access.js';
import {
  cancelSchema,
  confirmSchema,
  languageSchema,
  messageSchema,
  requestSchema,
} from '../modules/farmer/routes.js';
for (const [name, spec] of Object.entries(commands))
  paths['/operations/' + name] = {
    post: {
      tags: ['operations'],
      summary: name + ' · ' + spec.permission,
      security: secured,
      requestBody: body(jsonSchema(spec.schema)),
      responses: { ...responses, 201: success },
    },
  };
for (const name of [...Object.keys(views), 'summary', 'reports'])
  paths['/operations/' + name] = {
    get: { tags: ['operations'], security: secured, responses },
  };
paths['/bookings/{id}/transition'] = {
  parameters: [idParameter],
  post: {
    tags: ['bookings'],
    security: secured,
    requestBody: body(jsonSchema(transitionSchema)),
    responses,
  },
};
const publicPost = (schema, tag) => ({
  post: { tags: [tag], requestBody: body(jsonSchema(schema)), responses },
});
paths['/auth/forgot-password'] = publicPost(forgotPasswordSchema, 'auth');
paths['/auth/forgot-password'].post.responses = { ...responses, 202: success };
paths['/auth/reset-password'] = publicPost(resetPasswordSchema, 'auth');
paths['/field-confirmation/preview'] = publicPost(
  z.object({ token: z.string().length(43) }),
  'jobs',
);
paths['/field-confirmation/confirm'] = publicPost(
  z.object({
    token: z.string().length(43),
    name: z.string(),
    accepted: z.literal(true),
  }),
  'jobs',
);
paths['/operations/jobs/{id}/confirmation-link'] = {
  parameters: [idParameter],
  post: { tags: ['jobs'], security: secured, responses },
};
paths['/operations/emailReminder'] = {
  post: {
    tags: ['operations'],
    security: secured,
    requestBody: body(jsonSchema(z.object({ invoice: z.string() }))),
    responses,
  },
};
paths['/operations/emailInvoice'] = {
  post: {
    ...paths['/operations/emailReminder'].post,
    summary: 'Email the invoice to the farmer with its PDF attached',
  },
};
const pdfFile = {
  ...responses,
  200: {
    description: 'PDF file',
    content: {
      'application/pdf': { schema: { type: 'string', format: 'binary' } },
    },
  },
};
paths['/operations/invoices/{id}/pdf'] = {
  parameters: [idParameter],
  get: { tags: ['billing'], security: secured, responses: pdfFile },
};
paths['/operations/invoices/{id}/link'] = {
  parameters: [idParameter],
  get: {
    tags: ['billing'],
    summary: 'Private page where the farmer views and pays this invoice',
    security: secured,
    responses,
  },
};
paths['/business'] = {
  get: { tags: ['billing'], security: secured, responses },
  put: {
    tags: ['billing'],
    summary: 'Company details printed on invoices',
    security: secured,
    requestBody: body(jsonSchema(businessSchema)),
    responses,
  },
};
const billToken = z.object({ token: z.string() });
for (const [name, summary] of [
  ['view', 'The bill behind a private link'],
  ['pdf', 'The same bill as a PDF'],
  ['pay', 'Create a Razorpay order for the balance'],
])
  paths['/public/bills/' + name] = {
    post: { ...publicPost(billToken, 'billing').post, summary },
  };
paths['/public/bills/pdf'].post.responses = pdfFile;
paths['/public/bills/pay'].post.responses = { ...responses, 201: success };
paths['/public/bills/paid'] = publicPost(paymentReport, 'billing');
// Farmers have a session of their own. It opens nothing outside /farmer.
const asFarmer = [{ farmerCookie: [] }];
for (const [name, schema, summary] of [
  ['code', phoneSchema, 'Email a sign-in code; the answer is always the same'],
  ['verify', codeSchema, 'Sign in with the code'],
  ['link', linkSchema, 'Sign in with the link from the office'],
])
  paths['/farmer/auth/' + name] = {
    post: { ...publicPost(schema, 'farmer portal').post, summary },
  };
for (const [path, method, summary, schema] of [
  ['/auth/logout', 'post', 'End every session of this farmer'],
  ['/me', 'get', 'Own details, fields and how to reach the office'],
  ['/me', 'patch', 'Change the language', languageSchema],
  ['/home', 'get', 'Work to confirm, amount due and coming bookings'],
  ['/services', 'get', 'Services that can be requested'],
  ['/bookings', 'get', 'Own bookings, newest first'],
  ['/bookings', 'post', 'Request a machine', requestSchema],
  ['/bookings/{id}', 'get', 'One own booking'],
  ['/bookings/{id}/cancel', 'post', 'Cancel an own booking', cancelSchema],
  [
    '/bookings/{id}/confirm-work',
    'post',
    'Accept the measured work',
    confirmSchema,
  ],
  ['/bills', 'get', 'Own bills with their private pages'],
  ['/messages', 'post', 'Write to the office', messageSchema],
]) {
  paths['/farmer' + path] ??= path.includes('{id}')
    ? { parameters: [idParameter] }
    : {};
  paths['/farmer' + path][method] = {
    tags: ['farmer portal'],
    summary,
    security: asFarmer,
    ...(schema ? { requestBody: body(jsonSchema(schema)) } : {}),
    responses,
  };
}
paths['/farmers/{id}/portal-access'] = {
  parameters: [idParameter],
  ...Object.fromEntries(
    [
      ['get', 'Last sign-in and whether an unused link exists'],
      ['post', 'Create a sign-in link: 48 hours, one use'],
      ['delete', 'End every session of this farmer'],
    ].map(([method, summary]) => [
      method,
      { tags: ['farmers'], summary, security: secured, responses },
    ]),
  ),
};
paths['/payments/razorpay/webhook'] = {
  post: {
    tags: ['billing'],
    summary: 'Razorpay payment events, verified by X-Razorpay-Signature',
    responses,
  },
};
paths['/users/me'] = {
  patch: {
    tags: ['users'],
    summary: 'Update your own profile',
    security: secured,
    requestBody: body(jsonSchema(profileSchema)),
    responses,
  },
};
for (const name of ['jobs', 'deposits'])
  paths['/operations/' + name + '/{id}/photos'] = {
    parameters: [idParameter],
    post: {
      tags: ['operations'],
      security: secured,
      requestBody: paths['/equipment/{id}/image'].post.requestBody,
      responses,
    },
  };
const queryStrings = (names) =>
  names.map((name) => ({
    name,
    in: 'query',
    required: true,
    schema: { type: 'string' },
  }));
paths['/operations/available'] = {
  get: {
    tags: ['operations'],
    security: secured,
    parameters: queryStrings(['booking', 'travelMinutes', 'kind']),
    responses,
  },
};
for (const portal of ['manager', 'staff', 'operator', 'mechanic'])
  paths['/portal/' + portal] = {
    get: {
      tags: ['portals'],
      summary: `Live work for the ${portal} portal; other roles receive 403`,
      security: secured,
      responses,
    },
  };
paths['/portal/engine-hours'] = {
  get: {
    tags: ['portals'],
    security: secured,
    parameters: queryStrings(['equipment']),
    responses,
  },
};
paths['/users/{id}/permissions'] = {
  parameters: [idParameter],
  put: {
    tags: ['users'],
    summary: 'Grant or withdraw permissions beyond the role defaults',
    security: secured,
    requestBody: body(jsonSchema(permissionsSchema)),
    responses,
  },
};
paths['/users/{id}/activity'] = {
  parameters: [idParameter],
  get: { tags: ['users'], security: secured, responses },
};
paths['/notifications/read-all'] = {
  post: { tags: ['notifications'], security: secured, responses },
};
paths['/push/key'] = {
  get: {
    tags: ['notifications'],
    summary: 'Public key for push notifications, or null while they are off',
    security: secured,
    responses,
  },
};
paths['/push/devices'] = {
  post: {
    tags: ['notifications'],
    summary: 'Register this browser for push notifications · jobs:work',
    security: secured,
    requestBody: body(jsonSchema(deviceSchema)),
    responses: { ...responses, 201: success },
  },
};
// Field devices repeat submissions safely by sending the same operation ID.
const deviceHeaders = ['X-Operation-Id', 'X-Device-Time'].map((name) => ({
  name,
  in: 'header',
  required: false,
  schema: { type: 'string' },
}));
for (const name of [
  'acknowledge',
  'enRoute',
  'start',
  'progress',
  'finish',
  'resubmit',
])
  paths['/operations/' + name].post.parameters = deviceHeaders;
paths['/operations/jobs/{id}/photos'].post.parameters = [deviceHeaders[0]];
paths['/users/me/photo'] = {
  post: {
    tags: ['users'],
    summary: 'Replace your profile picture (512 KB maximum)',
    security: secured,
    requestBody: paths['/equipment/{id}/image'].post.requestBody,
    responses,
  },
  delete: { tags: ['users'], security: secured, responses },
};
paths['/users/{id}/photo'] = {
  parameters: [idParameter],
  get: { tags: ['users'], security: secured, responses },
};
paths['/operations/reports'].get.parameters = queryStrings([
  'report',
  'from',
  'to',
  'period',
]);
export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'Agri Rental API',
    version: '1.0.0',
    description:
      'AgriDesk rental ERP. Currency fields are integer INR paise. Rentals are charged by the hour; field areas are recorded in acres. Permissions and operational boundaries are documented in docs/architecture.md.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      farmerCookie: {
        type: 'apiKey',
        in: 'cookie',
        name:
          process.env.NODE_ENV === 'production'
            ? '__Host-agri_farmer'
            : 'agri_farmer',
      },
      sessionCookie: {
        type: 'apiKey',
        in: 'cookie',
        name:
          process.env.NODE_ENV === 'production'
            ? '__Host-agri_session'
            : 'agri_session',
      },
    },
  },
  paths,
};
