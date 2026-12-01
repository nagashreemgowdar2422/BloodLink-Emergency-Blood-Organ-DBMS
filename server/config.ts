// Runtime configuration state (initialized from environment variables)
let donationCooldownDays = Math.max(
  1,
  Math.min(365, Number.parseInt(process.env.DONATION_COOLDOWN_DAYS || '90', 10) || 90)
);

export function getDonationCooldownDays(): number {
  return donationCooldownDays;
}

export function setDonationCooldownDays(days: number): number {
  donationCooldownDays = Math.max(1, Math.min(365, Math.round(days)));
  return donationCooldownDays;
}
