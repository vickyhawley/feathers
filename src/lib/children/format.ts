const numberFormat = new Intl.NumberFormat('en-GB');

export const formatCount = (count: number): string => numberFormat.format(count);

export function formatAge(age: number): string {
  if (age === 0) return 'Under one year old';
  return age === 1 ? '1 year old' : `${age} years old`;
}
