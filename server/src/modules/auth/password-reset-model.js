import mongoose from 'mongoose';
import { LoginChallenge } from './model.js';

export const PasswordReset = mongoose.model(
  'PasswordReset',
  LoginChallenge.schema.clone(),
);
