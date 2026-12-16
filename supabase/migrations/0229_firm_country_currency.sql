-- 0229 — Each firm has its own country and billing currency.
--
-- The Counsel is now sold to law firms everywhere (2026-12-16), but every
-- amount in the app was shown in naira. A firm's currency is now kept in
-- organizations.settings->>'currency' (ISO 4217), next to the country that
-- sign-up already stores in settings->>'country'.
--
--  * Every existing firm is set to NGN, so nothing changes for them.
--  * New firms get the currency of their country (USD when unknown/Other).
--  * set_firm_region(): a Managing Partner (organization.manage) can change
--    country and currency in Firm Settings.
--  * Payroll (Nigerian PAYE/pension/NHF) stays available to NGN firms only;
--    that rule lives in the app (usePlanFeature).
--
-- public.currency_for_country() is generated from the same list as
-- src/shared/lib/country-currency.ts. Keep the two in step.

create or replace function public.currency_for_country(p_country text)
returns text
language sql
immutable
as $$
  select case trim(coalesce(p_country, ''))
    when 'Afghanistan' then 'AFN'
    when 'Albania' then 'ALL'
    when 'Algeria' then 'DZD'
    when 'Andorra' then 'EUR'
    when 'Angola' then 'AOA'
    when 'Antigua and Barbuda' then 'XCD'
    when 'Argentina' then 'ARS'
    when 'Armenia' then 'AMD'
    when 'Australia' then 'AUD'
    when 'Austria' then 'EUR'
    when 'Azerbaijan' then 'AZN'
    when 'Bahamas' then 'BSD'
    when 'Bahrain' then 'BHD'
    when 'Bangladesh' then 'BDT'
    when 'Barbados' then 'BBD'
    when 'Belarus' then 'BYN'
    when 'Belgium' then 'EUR'
    when 'Belize' then 'BZD'
    when 'Benin' then 'XOF'
    when 'Bhutan' then 'BTN'
    when 'Bolivia' then 'BOB'
    when 'Bosnia and Herzegovina' then 'BAM'
    when 'Botswana' then 'BWP'
    when 'Brazil' then 'BRL'
    when 'Brunei' then 'BND'
    when 'Bulgaria' then 'BGN'
    when 'Burkina Faso' then 'XOF'
    when 'Burundi' then 'BIF'
    when 'Cabo Verde' then 'CVE'
    when 'Cambodia' then 'KHR'
    when 'Cameroon' then 'XAF'
    when 'Canada' then 'CAD'
    when 'Central African Republic' then 'XAF'
    when 'Chad' then 'XAF'
    when 'Chile' then 'CLP'
    when 'China' then 'CNY'
    when 'Colombia' then 'COP'
    when 'Comoros' then 'KMF'
    when 'Congo' then 'XAF'
    when 'Costa Rica' then 'CRC'
    when 'Croatia' then 'EUR'
    when 'Cuba' then 'CUP'
    when 'Cyprus' then 'EUR'
    when 'Czechia' then 'CZK'
    when 'Côte d’Ivoire' then 'XOF'
    when 'Democratic Republic of the Congo' then 'CDF'
    when 'Denmark' then 'DKK'
    when 'Djibouti' then 'DJF'
    when 'Dominica' then 'XCD'
    when 'Dominican Republic' then 'DOP'
    when 'Ecuador' then 'USD'
    when 'Egypt' then 'EGP'
    when 'El Salvador' then 'USD'
    when 'Equatorial Guinea' then 'XAF'
    when 'Eritrea' then 'ERN'
    when 'Estonia' then 'EUR'
    when 'Eswatini' then 'SZL'
    when 'Ethiopia' then 'ETB'
    when 'Fiji' then 'FJD'
    when 'Finland' then 'EUR'
    when 'France' then 'EUR'
    when 'Gabon' then 'XAF'
    when 'Gambia' then 'GMD'
    when 'Georgia' then 'GEL'
    when 'Germany' then 'EUR'
    when 'Ghana' then 'GHS'
    when 'Greece' then 'EUR'
    when 'Grenada' then 'XCD'
    when 'Guatemala' then 'GTQ'
    when 'Guinea' then 'GNF'
    when 'Guinea-Bissau' then 'XOF'
    when 'Guyana' then 'GYD'
    when 'Haiti' then 'HTG'
    when 'Honduras' then 'HNL'
    when 'Hong Kong' then 'HKD'
    when 'Hungary' then 'HUF'
    when 'Iceland' then 'ISK'
    when 'India' then 'INR'
    when 'Indonesia' then 'IDR'
    when 'Iran' then 'IRR'
    when 'Iraq' then 'IQD'
    when 'Ireland' then 'EUR'
    when 'Israel' then 'ILS'
    when 'Italy' then 'EUR'
    when 'Jamaica' then 'JMD'
    when 'Japan' then 'JPY'
    when 'Jordan' then 'JOD'
    when 'Kazakhstan' then 'KZT'
    when 'Kenya' then 'KES'
    when 'Kiribati' then 'AUD'
    when 'Kosovo' then 'EUR'
    when 'Kuwait' then 'KWD'
    when 'Kyrgyzstan' then 'KGS'
    when 'Laos' then 'LAK'
    when 'Latvia' then 'EUR'
    when 'Lebanon' then 'LBP'
    when 'Lesotho' then 'LSL'
    when 'Liberia' then 'LRD'
    when 'Libya' then 'LYD'
    when 'Liechtenstein' then 'CHF'
    when 'Lithuania' then 'EUR'
    when 'Luxembourg' then 'EUR'
    when 'Madagascar' then 'MGA'
    when 'Malawi' then 'MWK'
    when 'Malaysia' then 'MYR'
    when 'Maldives' then 'MVR'
    when 'Mali' then 'XOF'
    when 'Malta' then 'EUR'
    when 'Marshall Islands' then 'USD'
    when 'Mauritania' then 'MRU'
    when 'Mauritius' then 'MUR'
    when 'Mexico' then 'MXN'
    when 'Micronesia' then 'USD'
    when 'Moldova' then 'MDL'
    when 'Monaco' then 'EUR'
    when 'Mongolia' then 'MNT'
    when 'Montenegro' then 'EUR'
    when 'Morocco' then 'MAD'
    when 'Mozambique' then 'MZN'
    when 'Myanmar' then 'MMK'
    when 'Namibia' then 'NAD'
    when 'Nauru' then 'AUD'
    when 'Nepal' then 'NPR'
    when 'Netherlands' then 'EUR'
    when 'New Zealand' then 'NZD'
    when 'Nicaragua' then 'NIO'
    when 'Niger' then 'XOF'
    when 'Nigeria' then 'NGN'
    when 'North Korea' then 'KPW'
    when 'North Macedonia' then 'MKD'
    when 'Norway' then 'NOK'
    when 'Oman' then 'OMR'
    when 'Pakistan' then 'PKR'
    when 'Palau' then 'USD'
    when 'Palestine' then 'ILS'
    when 'Panama' then 'PAB'
    when 'Papua New Guinea' then 'PGK'
    when 'Paraguay' then 'PYG'
    when 'Peru' then 'PEN'
    when 'Philippines' then 'PHP'
    when 'Poland' then 'PLN'
    when 'Portugal' then 'EUR'
    when 'Qatar' then 'QAR'
    when 'Romania' then 'RON'
    when 'Russia' then 'RUB'
    when 'Rwanda' then 'RWF'
    when 'Saint Kitts and Nevis' then 'XCD'
    when 'Saint Lucia' then 'XCD'
    when 'Saint Vincent and the Grenadines' then 'XCD'
    when 'Samoa' then 'WST'
    when 'San Marino' then 'EUR'
    when 'Saudi Arabia' then 'SAR'
    when 'Senegal' then 'XOF'
    when 'Serbia' then 'RSD'
    when 'Seychelles' then 'SCR'
    when 'Sierra Leone' then 'SLE'
    when 'Singapore' then 'SGD'
    when 'Slovakia' then 'EUR'
    when 'Slovenia' then 'EUR'
    when 'Solomon Islands' then 'SBD'
    when 'Somalia' then 'SOS'
    when 'South Africa' then 'ZAR'
    when 'South Korea' then 'KRW'
    when 'South Sudan' then 'SSP'
    when 'Spain' then 'EUR'
    when 'Sri Lanka' then 'LKR'
    when 'Sudan' then 'SDG'
    when 'Suriname' then 'SRD'
    when 'Sweden' then 'SEK'
    when 'Switzerland' then 'CHF'
    when 'Syria' then 'SYP'
    when 'São Tomé and Príncipe' then 'STN'
    when 'Taiwan' then 'TWD'
    when 'Tajikistan' then 'TJS'
    when 'Tanzania' then 'TZS'
    when 'Thailand' then 'THB'
    when 'Timor-Leste' then 'USD'
    when 'Togo' then 'XOF'
    when 'Tonga' then 'TOP'
    when 'Trinidad and Tobago' then 'TTD'
    when 'Tunisia' then 'TND'
    when 'Turkey' then 'TRY'
    when 'Turkmenistan' then 'TMT'
    when 'Tuvalu' then 'AUD'
    when 'Uganda' then 'UGX'
    when 'Ukraine' then 'UAH'
    when 'United Arab Emirates' then 'AED'
    when 'United Kingdom' then 'GBP'
    when 'United States' then 'USD'
    when 'Uruguay' then 'UYU'
    when 'Uzbekistan' then 'UZS'
    when 'Vanuatu' then 'VUV'
    when 'Vatican City' then 'EUR'
    when 'Venezuela' then 'VES'
    when 'Vietnam' then 'VND'
    when 'Yemen' then 'YER'
    when 'Zambia' then 'ZMW'
    when 'Zimbabwe' then 'USD'
    when 'Republic of the Congo' then 'XAF'
    else 'USD'
  end;
$$;
grant execute on function public.currency_for_country(text) to authenticated, service_role;

-- Existing firms: naira, exactly as before.
update public.organizations
   set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('currency', 'NGN')
 where coalesce(settings->>'currency', '') = '';

-- New firms (and any write that drops it): fill the currency from the country.
create or replace function public.organizations_default_currency()
returns trigger
language plpgsql
as $$
begin
  if coalesce(new.settings->>'currency', '') = '' then
    new.settings := coalesce(new.settings, '{}'::jsonb)
      || jsonb_build_object('currency', public.currency_for_country(new.settings->>'country'));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_organizations_default_currency on public.organizations;
create trigger trg_organizations_default_currency
  before insert or update of settings on public.organizations
  for each row execute function public.organizations_default_currency();

-- Firm Settings: change country and/or currency.
create or replace function public.set_firm_region(p_org uuid, p_country text, p_currency text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_country text := nullif(trim(p_country), '');
  v_currency text := upper(nullif(trim(p_currency), ''));
  v_old jsonb;
begin
  if not public.member_has_permission(p_org, auth.uid(), 'organization.manage') then
    raise exception 'Only someone who can manage firm settings can change the country or currency' using errcode = '42501';
  end if;
  if v_country is null then raise exception 'Choose a country'; end if;
  if v_currency is null or v_currency !~ '^[A-Z]{3}$' then raise exception 'Choose a currency'; end if;

  select settings into v_old from public.organizations where id = p_org;
  update public.organizations
     set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('country', v_country, 'currency', v_currency)
   where id = p_org;

  if v_old->>'currency' is distinct from v_currency or v_old->>'country' is distinct from v_country then
    perform public.log_audit(p_org, 'organization.region_changed', 'organization', p_org,
      'Country/currency set to ' || v_country || ' / ' || v_currency,
      jsonb_build_object('from', jsonb_build_object('country', v_old->>'country', 'currency', v_old->>'currency'),
                         'to', jsonb_build_object('country', v_country, 'currency', v_currency)));
  end if;
end;
$$;
revoke all on function public.set_firm_region(uuid, text, text) from public, anon;
grant execute on function public.set_firm_region(uuid, text, text) to authenticated;
