import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { User } from '../../models/index.js';
import { env } from '../../config/env.js';
import { assert } from '../../utils/errors.js';
import { audit } from '../../services/audit.js';
// A precomputed bcrypt hash keeps nonexistent-account checks on the same slow path.
const dummyHash = bcrypt.hashSync('unusable-account-password', 12);
export async function signIn(req, credentials) {
  const user = await User.findOne({
    email: credentials.email,
    active: true,
    deletedAt: null,
  }).select('+passwordHash');
  const valid = await bcrypt.compare(
    credentials.password,
    user?.passwordHash || dummyHash,
  );
  assert(user && valid, 401, 'Email or password is incorrect.');
  req.user = user;
  await audit(req, 'login', 'users', user);
  const token = jwt.sign({ version: user.tokenVersion }, env.JWT_SECRET, {
    subject: user.id,
    expiresIn: env.JWT_EXPIRES_IN,
    algorithm: 'HS256',
    issuer: 'agri-rental',
    audience: 'agri-internal',
  });
  return { user, token };
}
