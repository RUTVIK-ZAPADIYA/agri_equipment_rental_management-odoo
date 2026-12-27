import { Farmer, Task, User, Village } from '../../models/index.js';
import { audit } from '../../services/audit.js';
import { notifyHolders } from '../../services/notify.js';
import { withPhone } from '../public/requests.js';
/**
 * The customer record a new account opens, or null if a person has to decide.
 * Only the email address is proven at this point. A phone number that already
 * belongs to a customer therefore never opens that customer's bookings, and no
 * second record is made for it either.
 */
export async function admitFarmer(req, request, session) {
  const village =
    request.village &&
    (await Village.findOne({ _id: request.village, deletedAt: null }).session(
      session,
    ));
  const known = await Farmer.find({ email: request.email, deletedAt: null })
    .collation({ locale: 'en', strength: 2 })
    .limit(2)
    .session(session);
  if (
    known.length === 1 &&
    !(await User.exists({ farmer: known[0]._id }).session(session))
  )
    return known[0];
  if (
    !known.length &&
    village &&
    !(await withPhone(request.phone, session)).length
  ) {
    const [farmer] = await Farmer.create(
      [
        {
          name: request.name,
          phone: request.phone,
          email: request.email,
          village: village._id,
        },
      ],
      { session },
    );
    await audit(req, 'create', 'farmers', farmer, session);
    await notifyHolders(
      'farmers:write',
      'New farmer registered',
      `${farmer.name} from ${village.name} created an account on the website.`,
      { session, path: `/farmers/${farmer._id}` },
    );
    return farmer;
  }
  const place = village?.name || request.villageName;
  await Task.create(
    [
      {
        kind: 'Farmer inquiry',
        title: `New farmer account to check: ${request.name}`,
        details: [
          `${request.name}, ${request.phone}`,
          place,
          request.email,
          'Find or add the farmer, then connect and activate the account under Team',
        ]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 500),
        channel: 'Website',
      },
    ],
    { session },
  );
  await notifyHolders(
    'users:write',
    'A farmer account waits for you',
    `${request.name} registered. Choose the farmer record and activate the account.`,
    { session, path: '/users' },
  );
  return null;
}
