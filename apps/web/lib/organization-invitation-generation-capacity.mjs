/**
 * Reserve receipt capacity before starting an external provider operation.
 * JavaScript Set mutations are synchronous, so competing requests cannot
 * over-reserve the same final slots between the capacity check and insertion.
 */
export function tryReserveResendGeneration(
  reservations,
  generationDigest,
  acceptedReceiptCount,
  maximumReceipts,
) {
  if (
    reservations.has(generationDigest) ||
    !Number.isInteger(acceptedReceiptCount) ||
    !Number.isInteger(maximumReceipts) ||
    acceptedReceiptCount < 0 ||
    maximumReceipts < 1 ||
    acceptedReceiptCount + reservations.size >= maximumReceipts
  ) {
    return false;
  }
  reservations.add(generationDigest);
  return true;
}

export function releaseResendGenerationReservation(reservations, generationDigest) {
  return reservations.delete(generationDigest);
}
