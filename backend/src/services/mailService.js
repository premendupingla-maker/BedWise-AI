export function createMailService(mailConfig, transport = null) {
  return {
    isConfigured() {
      return Boolean(mailConfig?.isConfigured);
    },

    async sendPasswordReset({ to, name, resetToken, expiresAt }) {
      if (!mailConfig?.isConfigured) {
        return {
          configured: false,
          delivered: false,
          provider: mailConfig?.provider || 'none',
        };
      }

      if (!transport || typeof transport.sendMail !== 'function') {
        throw new Error(
          'Mail provider is configured, but no mail transport adapter is registered.'
        );
      }

      await transport.sendMail({
        from: mailConfig.from,
        to,
        subject: 'BedWise AI Password Reset',
        text: `Hello ${name},\n\nUse the following token to reset your password before ${expiresAt.toISOString()}:\n${resetToken}\n`,
      });

      return {
        configured: true,
        delivered: true,
        provider: mailConfig.provider,
      };
    },
  };
}
