// dates are "YYYY-MM-DD". bornAfter ফাঁকা থাকলে বয়সসীমা নেই।
export function isEligible(birthDate, bornAfter) {
  return !bornAfter || birthDate > bornAfter;
}
