import mongoose from 'mongoose';
import { User } from '../models/User.js';

export function createMongooseUserRepository() {
  return {
    async findDuplicate({ email, usernameNormalized }) {
      return User.findOne({
        $or: [{ email }, { usernameNormalized }],
      }).lean();
    },

    async findByIdentifierForAuth(identifierNormalized) {
      return User.findOne({
        $or: [{ email: identifierNormalized }, { usernameNormalized: identifierNormalized }],
      }).select('+passwordHash +tokenVersion');
    },

    async findByEmailForReset(emailNormalized) {
      return User.findOne({ email: emailNormalized, isActive: true }).select(
        '+passwordResetTokenHash +passwordResetExpiresAt +tokenVersion'
      );
    },

    async findByValidResetTokenHash(tokenHash, now = new Date()) {
      return User.findOne({
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: now },
        isActive: true,
      }).select('+passwordHash +passwordResetTokenHash +passwordResetExpiresAt +tokenVersion');
    },

    async findByIdForAuth(id) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return null;
      }
      return User.findById(id).select('+tokenVersion');
    },

    async createUser(userData) {
      const user = new User(userData);
      await user.save();
      return user;
    },

    async saveUser(user) {
      await user.save();
      return user;
    },
  };
}
