/**
 * Which price list a firm pays from (0253). Nigeria pays in naira; every other
 * African country pays the lower Africa dollar price; everyone else pays the
 * standard dollar price. Mirrors public.is_african_country() /
 * public.price_list_for_country() in the database, which has the final say.
 * Never shown on the public (global) pricing page: only inside the app, once a
 * firm has picked its country.
 */
export type PriceList = 'standard' | 'africa'

export const AFRICAN_COUNTRIES: readonly string[] = [
  'Algeria', 'Angola', 'Benin', 'Botswana', 'Burkina Faso', 'Burundi', 'Cabo Verde', 'Cameroon',
  'Central African Republic', 'Chad', 'Comoros', 'Congo', 'Côte d’Ivoire', 'Democratic Republic of the Congo',
  'Djibouti', 'Egypt', 'Equatorial Guinea', 'Eritrea', 'Eswatini', 'Ethiopia', 'Gabon', 'Gambia', 'Ghana',
  'Guinea', 'Guinea-Bissau', 'Kenya', 'Lesotho', 'Liberia', 'Libya', 'Madagascar', 'Malawi', 'Mali',
  'Mauritania', 'Mauritius', 'Morocco', 'Mozambique', 'Namibia', 'Niger', 'Nigeria', 'Rwanda', 'Senegal',
  'Seychelles', 'Sierra Leone', 'Somalia', 'South Africa', 'South Sudan', 'Sudan', 'São Tomé and Príncipe',
  'Tanzania', 'Togo', 'Tunisia', 'Uganda', 'Zambia', 'Zimbabwe', 'Republic of the Congo',
]

export function priceListForCountry(country: string | null | undefined): PriceList {
  const c = (country ?? '').trim()
  return c !== '' && c !== 'Nigeria' && AFRICAN_COUNTRIES.includes(c) ? 'africa' : 'standard'
}
