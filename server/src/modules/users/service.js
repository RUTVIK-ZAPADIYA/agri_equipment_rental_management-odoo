import * as M from '../../models/index.js';
import { allows, effective, ownerGrantOnly } from '../../config/permissions.js';
import { assert } from '../../utils/errors.js';
import { atomic } from '../../config/db.js';
import { audit } from '../../services/audit.js';
/**
 * Someone who manages accounts for the Owner may only touch accounts that hold
 * no more than they do themselves, and never their own. This closes both
 * granting oneself access and taking over a stronger account.
 */
export function assertDelegable(actor, before, after) {
  if (actor.role === 'Owner') return;
  assert(
    !before || String(before._id) !== String(actor._id),
    403,
    'Ask the business owner to change your own account.',
  );
  for (const account of [before, after].filter(Boolean))
    assert(
      account.role !== 'Owner' &&
        effective(account).every(
          (p) => allows(actor, p) && !ownerGrantOnly.includes(p),
        ),
      403,
      'You cannot manage an account with more access than your own.',
    );
}
/** Adds the employee record and the resulting permissions to account rows. */
export async function accountDetails(items) {
  const employees = await M.Employee.find({
    user: { $in: items.map((i) => i._id) },
    deletedAt: null,
  })
    .select('name phone jobTitle active user')
    .lean();
  const byUser = new Map(employees.map((e) => [String(e.user), e]));
  for (const item of items) {
    item.employee = byUser.get(String(item._id)) || null;
    item.permissions = effective(item);
  }
}
/** A Farmer account always belongs to one customer, and no other account does. */
export async function linkFarmer(req, data, old, account, session) {
  if (account.role !== 'Farmer') {
    assert(!data.farmer, 422, 'Only a Farmer account belongs to a farmer.');
    if (old?.farmer) data.farmer = null;
    return;
  }
  assert(
    allows(req.user, 'farmers:write'),
    403,
    'You need permission to edit farmers for this.',
  );
  assert(account.farmer, 422, 'Choose the farmer this account belongs to.');
  if (!data.farmer) return;
  assert(
    await M.Farmer.exists({ _id: data.farmer, deletedAt: null }).session(
      session,
    ),
    422,
    'The selected farmer is unavailable.',
  );
  assert(
    !(await M.User.exists({
      farmer: data.farmer,
      _id: { $ne: old?._id },
    }).session(session)),
    409,
    'This farmer already has an account.',
  );
}
export async function linkEmployee(req, user, choice, session) {
  assert(
    !['Owner', 'Farmer'].includes(user.role),
    422,
    'This role does not use an employee record.',
  );
  const linked = await M.Employee.findOne({ user: user._id }).session(session);
  if (linked && (choice === 'new' || linked.id === choice)) {
    assert(
      choice !== 'new',
      409,
      'This account already has an employee record.',
    );
    return;
  }
  assert(!linked, 409, 'This account already has an employee record.');
  if (choice === 'new') {
    assert(
      user.phone,
      422,
      'Enter a phone number to create the employee record.',
    );
    const [employee] = await M.Employee.create(
      [
        {
          name: user.name,
          phone: user.phone,
          jobTitle: user.role,
          user: user._id,
        },
      ],
      { session },
    );
    await audit(req, 'create', 'employees', employee, session);
    return;
  }
  const employee = await M.Employee.findOneAndUpdate(
    {
      _id: choice,
      user: null,
      jobTitle: user.role,
      active: true,
      deletedAt: null,
    },
    { $set: { user: user._id } },
    { session, returnDocument: 'after' },
  );
  assert(
    employee,
    409,
    'Choose an active employee with the same position who has no account yet.',
  );
  await audit(req, 'link account', 'employees', employee, session);
}
/**
 * Operators and mechanics receive work through their employee record, so an
 * active account always has one: the record with the same phone, or a new one.
 */
export async function ensureEmployee(req, user, session = null) {
  if (!user.active || !['Operator', 'Mechanic'].includes(user.role)) return;
  if (await M.Employee.exists({ user: user._id }).session(session)) return;
  const known =
    user.phone &&
    (await M.Employee.findOneAndUpdate(
      {
        phone: user.phone,
        user: null,
        jobTitle: user.role,
        active: true,
        deletedAt: null,
      },
      { $set: { user: user._id } },
      { session, returnDocument: 'after' },
    ));
  const employee =
    known ||
    (
      await M.Employee.create(
        [
          {
            name: user.name,
            phone: user.phone || undefined,
            jobTitle: user.role,
            user: user._id,
          },
        ],
        { session },
      )
    )[0];
  await audit(
    req,
    known ? 'link account' : 'create',
    'employees',
    employee,
    session,
  );
  return employee;
}
/** Work that still depends on this person. */
async function openWork(employee, session) {
  const checks = await Promise.all([
    M.OperatorAssignment.exists({ employee, status: 'Assigned' }).session(
      session,
    ),
    M.Job.exists({
      employee,
      status: { $in: ['Scheduled', 'In Progress', 'Returned'] },
    }).session(session),
    M.MaintenanceRecord.exists({
      mechanic: employee,
      status: { $in: ['Planned', 'In Progress', 'Awaiting approval'] },
    }).session(session),
  ]);
  return checks.some(Boolean);
}
export async function unlinkEmployee(user, session) {
  const employee = await M.Employee.findOne({ user: user._id }).session(
    session,
  );
  if (!employee) return;
  assert(
    !(await openWork(employee._id, session)),
    409,
    'Finish or reassign this person’s open work before changing the role.',
  );
  // The employee record keeps its history; only the sign-in is disconnected.
  employee.set('user', undefined);
  await employee.save({ session });
}
export async function savePermissions(req, userId, input) {
  const grants = [...new Set(input.grants)];
  const revokes = [...new Set(input.revokes)];
  return atomic(async (session) => {
    const user = await M.User.findOne({ _id: userId, deletedAt: null }).session(
      session,
    );
    assert(user, 404, 'Record not found.');
    assert(
      user.role !== 'Owner',
      409,
      'The owner always has every permission.',
    );
    assert(
      user.role !== 'Farmer',
      409,
      'A farmer uses the farmer portal and has no team permissions.',
    );
    assert(
      !grants.some((p) => revokes.includes(p)),
      422,
      'A permission cannot be both granted and withdrawn.',
    );
    assertDelegable(req.user, user, {
      _id: user._id,
      role: user.role,
      permissionGrants: grants,
      permissionRevokes: revokes,
    });
    const before = effective(user);
    user.permissionGrants = grants;
    user.permissionRevokes = revokes;
    await user.save({ session });
    const after = effective(user);
    await audit(req, 'change permissions', 'users', user, session, {
      before: { removed: before.filter((p) => !after.includes(p)) },
      after: { added: after.filter((p) => !before.includes(p)) },
    });
    return { grants, revokes, permissions: after };
  });
}
export async function activity(userId) {
  const user = await M.User.findOne({ _id: userId, deletedAt: null });
  assert(user, 404, 'Record not found.');
  const entries = await M.AuditLog.find({
    $or: [{ actor: userId }, { resource: 'users', resourceId: userId }],
  })
    .select('action resource summary actor createdAt')
    .populate('actor', 'name')
    .sort({ createdAt: -1 })
    .limit(30);
  return { lastLoginAt: user.lastLoginAt || null, entries };
}
